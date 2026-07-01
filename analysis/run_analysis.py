"""
Full-moon market impact study.

For each instrument we build a daily "move" series (log-return for prices,
daily change in yield for the 10Y), map every Full Moon and New Moon to the
nearest trading session, and measure four event windows the user asked for:

  fm_day    : the full-moon session only
  end3      : 3 sessions ENDING on the full moon      (D-2, D-1, D)
  start3    : 3 sessions STARTING on the full moon     (D, D+1, D+2)
  center3   : 3 sessions CENTERED on the full moon     (D-1, D, D+1)
  center5   : full moon +/- 2 sessions                 (D-2 .. D+2)

Significance is assessed with a Monte-Carlo permutation test (random pseudo
event dates), which naturally accounts for window length and overlap, plus a
New-Moon control set (the Dichev-Janes / Yuan-Zheng-Zhu design).

A second module analyses the user's real hypothesis: does the full moon raise
the probability that a pre-existing ~2-week trend REVERSES?

Outputs analysis/output/results.json for the web app.
"""
from __future__ import annotations
import json, math, os
from datetime import date
import numpy as np
import pandas as pd
from scipy import stats

from moon import full_moons, new_moons

HERE = os.path.dirname(__file__)
DATA = os.path.join(HERE, "data")
OUT = os.path.join(HERE, "output")
os.makedirs(OUT, exist_ok=True)

RNG = np.random.default_rng(20260701)
B_PERM = 10000

WINDOWS = {
    "fm_day":  (0, 0),
    "end3":    (-2, 0),
    "start3":  (0, 2),
    "center3": (-1, 1),
    "center5": (-2, 2),
}
WINDOW_LABEL = {
    "fm_day": "Full-moon day only",
    "end3": "3 days ending on full moon",
    "start3": "3 days starting on full moon",
    "center3": "3 days centred on full moon",
    "center5": "Full moon ± 2 days (5-day)",
}


# ----------------------------------------------------------------------------
# Data loading -> per-instrument (dates[], move[]) where move[i] is realised on
# dates[i]. mode 'price' -> daily log return; mode 'yield' -> daily change in %.
# ----------------------------------------------------------------------------
def load_spx():
    df = pd.read_csv(os.path.join(DATA, "sp500_daily.csv"), parse_dates=["Date"])
    df = df[["Date", "Close"]].dropna().sort_values("Date")
    df = df[df["Date"] >= "1970-01-01"]
    dates = df["Date"].dt.date.to_numpy()
    close = df["Close"].to_numpy(dtype=float)
    move = np.diff(np.log(close))
    return dates[1:], move, "price"


def load_dxy():
    # Splice returns: DTWEXM (major, 1973-2019) up to 2005-12-31, then
    # DTWEXBGS (broad, 2006+). Work in return space so the level mismatch of the
    # two indices never creates an artificial jump; drop the one boundary day.
    maj = pd.read_csv(os.path.join(DATA, "dxy_major.csv"), parse_dates=["observation_date"])
    maj.columns = ["Date", "V"]
    maj = maj.dropna().sort_values("Date")
    maj = maj[(maj["Date"] >= "1973-01-01") & (maj["Date"] <= "2005-12-31")]
    brd = pd.read_csv(os.path.join(DATA, "dxy_broad.csv"), parse_dates=["observation_date"])
    brd.columns = ["Date", "V"]
    brd = brd.dropna().sort_values("Date")
    brd = brd[brd["Date"] >= "2006-01-01"]

    def rets(df):
        d = df["Date"].dt.date.to_numpy()
        v = df["V"].to_numpy(dtype=float)
        return d[1:], np.diff(np.log(v))

    dm, rm = rets(maj)
    dbb, rb = rets(brd)
    dates = np.concatenate([dm, dbb])
    move = np.concatenate([rm, rb])
    order = np.argsort(dates)
    return dates[order], move[order], "price"


def load_10y():
    df = pd.read_csv(os.path.join(DATA, "ust_yields.csv"), parse_dates=["date"])
    df = df[["date", "BC_10YEAR"]].dropna().sort_values("date")
    df = df[df["BC_10YEAR"] > 0]
    dates = df["date"].dt.date.to_numpy()
    y = df["BC_10YEAR"].to_numpy(dtype=float)
    move = np.diff(y)  # daily change in yield, percentage points
    return dates[1:], move, "yield"


# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------
def map_events_to_positions(dates, event_dates):
    """Nearest trading session to each phase date; return unique sorted positions."""
    dts = np.array([d.toordinal() for d in dates])
    pos = []
    for ed in event_dates:
        o = ed.toordinal()
        j = np.searchsorted(dts, o)
        cands = []
        if j < len(dts):
            cands.append((abs(dts[j] - o), j))
        if j > 0:
            cands.append((abs(dts[j - 1] - o), j - 1))
        if not cands:
            continue
        cands.sort()
        # tie -> later session (cands sorted by distance then position; later wins ties)
        best = min(cands, key=lambda c: (c[0], -c[1]))
        pos.append(best[1])
    return np.array(sorted(set(pos)))


def window_moves(move, lo, hi):
    """Cumulative move over positions [i+lo .. i+hi] for every valid i (vectorised)."""
    n = len(move)
    csum = np.concatenate([[0.0], np.cumsum(move)])  # csum[k]=sum(move[:k])
    left = np.arange(n) + lo
    right = np.arange(n) + hi
    valid = (left >= 0) & (right <= n - 1)
    out = np.full(n, np.nan)
    out[valid] = csum[right[valid] + 1] - csum[left[valid]]
    return out, valid


def to_pct(mode, x):
    """Convert a move to a human display value: % for price, bps for yield."""
    if mode == "price":
        return (math.expm1(x)) * 100.0
    return x * 100.0  # percentage points -> basis points


def perm_test(all_vals, valid_mask, event_pos, stat_event, n_boot=B_PERM):
    """Two-sided empirical p for the event mean vs random same-size samples."""
    pool = np.where(valid_mask)[0]
    vals = all_vals
    base_pool = vals[pool]
    base_mean = np.nanmean(base_pool)
    k = len(event_pos)
    means = np.empty(n_boot)
    for b in range(n_boot):
        samp = RNG.choice(pool, size=k, replace=False)
        means[b] = np.mean(vals[samp])
    diff = abs(stat_event - base_mean)
    p = (np.sum(np.abs(means - base_mean) >= diff) + 1) / (n_boot + 1)
    z = (stat_event - base_mean) / (np.std(means) + 1e-12)
    return base_mean, p, z


# ----------------------------------------------------------------------------
# Per-instrument analysis
# ----------------------------------------------------------------------------
def analyse_instrument(name, key, loader):
    dates, move, mode = loader()
    n = len(move)
    span = (str(dates[0]), str(dates[-1]))
    y0, y1 = dates[0].year, dates[-1].year
    fm = full_moons(y0, y1 + 1)
    nm = new_moons(y0, y1 + 1)
    fm_pos = map_events_to_positions(dates, [d.date() for d in fm])
    nm_pos = map_events_to_positions(dates, [d.date() for d in nm])

    unit = "%" if mode == "price" else "bps"
    result = {
        "name": name, "key": key, "mode": mode, "unit": unit,
        "span": span, "n_days": int(n),
        "n_full": int(len(fm_pos)), "n_new": int(len(nm_pos)),
        "windows": {},
        "event_study": {},
        "reversal": {},
    }

    for wk, (lo, hi) in WINDOWS.items():
        wm, valid = window_moves(move, lo, hi)
        disp = np.vectorize(lambda v: to_pct(mode, v))(wm)

        def stats_for(pos):
            pv = pos[valid[pos]]
            vals = wm[pv]
            dvals = disp[pv]
            return pv, vals, dvals

        fpos, fvals, fdisp = stats_for(fm_pos)
        npos, nvals, ndisp = stats_for(nm_pos)

        fmean_move = np.mean(fvals)
        base_mean, p_perm, z = perm_test(wm, valid, fpos, fmean_move)
        # Full vs New Welch t-test (on display units)
        t_fn, p_fn = stats.ttest_ind(fdisp, ndisp, equal_var=False)
        # baseline (all valid days) display mean
        base_disp = np.nanmean(disp[valid])

        result["windows"][wk] = {
            "label": WINDOW_LABEL[wk],
            "n": int(len(fvals)),
            "full_mean": float(np.mean(fdisp)),
            "full_median": float(np.median(fdisp)),
            "full_win_rate": float(np.mean(fvals > 0) * 100),
            "new_mean": float(np.mean(ndisp)),
            "baseline_mean": float(base_disp),
            "diff_vs_baseline": float(np.mean(fdisp) - base_disp),
            "p_perm": float(p_perm),
            "z": float(z),
            "t_full_vs_new": float(t_fn),
            "p_full_vs_new": float(p_fn),
            "annualized": float(np.mean(fvals) / (hi - lo + 1) * 252 * 100) if mode == "price" else None,
        }

    # ---- Event study: average cumulative move D-10..D+10 (relative to D) ----
    offs = list(range(-10, 11))
    csum = np.concatenate([[0.0], np.cumsum(move)])

    def avg_path(positions):
        path = []
        for off in offs:
            vals = []
            for i in positions:
                a, b = i, i + off
                if off >= 0:
                    lo_, hi_ = i + 1, i + off
                else:
                    lo_, hi_ = i + off + 1, i
                if lo_ < 0 or hi_ > n - 1 or hi_ < lo_ - 1:
                    continue
                s = csum[hi_ + 1] - csum[lo_] if hi_ >= lo_ else 0.0
                if off < 0:
                    s = -s
                vals.append(to_pct(mode, s))
            path.append(float(np.mean(vals)) if vals else None)
        return path

    result["event_study"] = {
        "offsets": offs,
        "full": avg_path(fm_pos),
        "new": avg_path(nm_pos),
    }

    # ---- Reversal analysis ----
    result["reversal"] = reversal_analysis(move, mode, fm_pos, nm_pos)
    return result


def reversal_analysis(move, mode, fm_pos, nm_pos):
    """PRE = 10-session move ending 3 days before D (~2 weeks, non-overlapping).
    For each forward window we test whether sign(FWD) flips sign(PRE)."""
    n = len(move)
    csum = np.concatenate([[0.0], np.cumsum(move)])

    def cum(lo, hi):  # inclusive positions, vectorised over i
        left = np.arange(n) + lo
        right = np.arange(n) + hi
        valid = (left >= 0) & (right <= n - 1)
        out = np.full(n, np.nan)
        out[valid] = csum[right[valid] + 1] - csum[left[valid]]
        return out, valid

    pre, pre_valid = cum(-12, -3)  # 10 sessions ending 3 before D
    fwd_defs = {
        "fm_day": (0, 0),
        "start3": (0, 2),
        "center3": (-1, 1),
        "end3": (-2, 0),
    }
    out = {"pre_desc": "cumulative move over the 10 sessions ending 3 days before the full moon",
           "variants": {}}

    # terciles of |pre| from baseline distribution
    abspre = np.abs(pre[pre_valid])
    q1, q2 = np.quantile(abspre, [1/3, 2/3])

    for fk, (lo, hi) in fwd_defs.items():
        fwd, fwd_valid = cum(lo, hi)
        valid = pre_valid & fwd_valid & (pre != 0)

        def rev_rate(positions):
            pos = positions[valid[positions]]
            if len(pos) == 0:
                return None
            r = np.sign(fwd[pos]) != np.sign(pre[pos])
            return pos, r

        allpos = np.where(valid)[0]
        _, base_r = rev_rate(allpos)
        fp, f_r = rev_rate(fm_pos)
        npo, n_r = rev_rate(nm_pos)

        base_rate = float(np.mean(base_r) * 100)
        full_rate = float(np.mean(f_r) * 100)
        new_rate = float(np.mean(n_r) * 100)

        # two-proportion z-test full vs baseline
        p1, n1 = np.mean(f_r), len(f_r)
        p0 = np.mean(base_r)
        se = math.sqrt(p0 * (1 - p0) / n1)
        zr = (p1 - p0) / se if se > 0 else 0.0
        pr = 2 * (1 - stats.norm.cdf(abs(zr)))

        # conditional forward means given prior up / down trend (display units)
        def cond_mean(positions, updown):
            pos = positions[valid[positions]]
            if updown == "up":
                pos = pos[pre[pos] > 0]
            else:
                pos = pos[pre[pos] < 0]
            if len(pos) == 0:
                return None
            return float(np.mean([to_pct(mode, v) for v in fwd[pos]]))

        # reversal rate by strength of prior trend (full moon)
        def rate_by_strength(positions):
            pos = positions[valid[positions]]
            ap = np.abs(pre[pos])
            r = np.sign(fwd[pos]) != np.sign(pre[pos])
            bins = {}
            for lbl, m in (("weak", ap <= q1), ("moderate", (ap > q1) & (ap <= q2)), ("strong", ap > q2)):
                bins[lbl] = float(np.mean(r[m]) * 100) if m.sum() else None
            return bins

        out["variants"][fk] = {
            "label": WINDOW_LABEL[fk],
            "n": int(len(f_r)),
            "full_reversal_rate": full_rate,
            "new_reversal_rate": new_rate,
            "baseline_reversal_rate": base_rate,
            "z": float(zr), "p": float(pr),
            "full_cond_up": cond_mean(fm_pos, "up"),
            "full_cond_down": cond_mean(fm_pos, "down"),
            "base_cond_up": cond_mean(allpos, "up"),
            "base_cond_down": cond_mean(allpos, "down"),
            "full_by_strength": rate_by_strength(fm_pos),
            "base_by_strength": rate_by_strength(allpos),
        }
    return out


def main():
    instruments = [
        ("S&P 500", "spx", load_spx),
        ("US Dollar Index (trade-weighted)", "dxy", load_dxy),
        ("US 10-Year Treasury Yield", "tnx", load_10y),
    ]
    results = {"generated": "2026-07-01", "n_perm": B_PERM, "instruments": []}
    for name, key, loader in instruments:
        print(f"Analysing {name} ...")
        r = analyse_instrument(name, key, loader)
        results["instruments"].append(r)
        print(f"  span {r['span']}, {r['n_days']} sessions, {r['n_full']} full moons")
    with open(os.path.join(OUT, "results.json"), "w") as f:
        json.dump(results, f, indent=2)
    print("Wrote", os.path.join(OUT, "results.json"))


if __name__ == "__main__":
    main()
