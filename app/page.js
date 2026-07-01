"use client";

import { useMemo, useState } from "react";
import data from "../data/results.json";
import {
  ResponsiveContainer, BarChart, Bar, Cell, LineChart, Line,
  XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, Legend,
} from "recharts";

const WINDOW_ORDER = ["fm_day", "end3", "start3", "center3", "center5"];
const REV_ORDER = ["fm_day", "start3", "center3", "end3"];
const SIG = 0.05;

const fmt = (x, d = 3) =>
  x === null || x === undefined || Number.isNaN(x) ? "—" : x.toFixed(d);
const signCls = (x) => (x > 0 ? "pos" : x < 0 ? "neg" : "");
const pCls = (p) => (p < SIG ? "sig" : "");

function Verdict() {
  const stats = useMemo(() => {
    let minP = 1, minRevP = 1, anySig = false, nWindows = 0, nRev = 0;
    for (const ins of data.instruments) {
      for (const wk of WINDOW_ORDER) {
        nWindows++;
        const p = ins.windows[wk].p_perm;
        if (p < minP) minP = p;
        if (p < SIG) anySig = true;
      }
      for (const fk of REV_ORDER) {
        nRev++;
        const p = ins.reversal.variants[fk].p;
        if (p < minRevP) minRevP = p;
      }
    }
    return { minP, minRevP, anySig, nWindows, nRev };
  }, []);
  const totalTests = stats.nWindows + stats.nRev;
  const bonf = SIG / totalTests;
  return (
    <div className="verdict">
      <span className="badge">VERDICT · NO ROBUST EFFECT</span>
      <h2>Across 50 years, the full moon does not reliably move the markets.</h2>
      <p>
        Testing three instruments × four window definitions × two lenses (raw
        returns and trend-reversals) — {totalTests} hypothesis tests in all — the
        smallest permutation p-value for any return window was{" "}
        <b>{stats.minP.toFixed(3)}</b>, and the smallest for the reversal
        hypothesis was <b>{stats.minRevP.toFixed(3)}</b>. None clear the
        conventional 0.05 bar, let alone the multiple-testing-adjusted bar of{" "}
        {bonf.toFixed(4)}. The tempting "reversal on the full moon" pattern
        exists in folklore but not, at any significant level, in the data. This
        matches the modern academic consensus: early studies found a small
        effect, later work shows it does not survive scrutiny.
      </p>
    </div>
  );
}

function WindowTable({ ins }) {
  return (
    <div className="card">
      <h4>Return windows around the full moon</h4>
      <p className="hint">
        Mean move of {ins.name} in each window vs. the all-days baseline and the
        new-moon control. Values in {ins.unit}. p is a 10,000-draw permutation
        test (full-moon window vs. random dates).
      </p>
      <table>
        <thead>
          <tr>
            <th>Window</th><th>n</th><th>Full</th><th>Baseline</th>
            <th>Δ</th><th>Win %</th><th>New</th><th>p</th>
          </tr>
        </thead>
        <tbody>
          {WINDOW_ORDER.map((wk) => {
            const w = ins.windows[wk];
            return (
              <tr key={wk}>
                <td>{w.label}</td>
                <td>{w.n}</td>
                <td className={signCls(w.full_mean)}>{fmt(w.full_mean)}</td>
                <td>{fmt(w.baseline_mean)}</td>
                <td className={signCls(w.diff_vs_baseline)}>
                  {w.diff_vs_baseline > 0 ? "+" : ""}{fmt(w.diff_vs_baseline)}
                </td>
                <td>{fmt(w.full_win_rate, 1)}</td>
                <td className={signCls(w.new_mean)}>{fmt(w.new_mean)}</td>
                <td className={pCls(w.p_perm)}>{fmt(w.p_perm)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MeanBars({ ins }) {
  const chart = WINDOW_ORDER.map((wk) => {
    const w = ins.windows[wk];
    return {
      name: w.label.replace("full moon", "FM").replace("Full-moon", "FM"),
      Full: +w.full_mean.toFixed(4),
      New: +w.new_mean.toFixed(4),
      Baseline: +w.baseline_mean.toFixed(4),
    };
  });
  return (
    <div className="card">
      <h4>Full moon vs. new moon vs. baseline</h4>
      <p className="hint">Mean move ({ins.unit}) by window. If the moon mattered, the gold bars would stand apart.</p>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={chart} margin={{ top: 6, right: 8, left: -18, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#26304f" />
          <XAxis dataKey="name" tick={{ fill: "#9aa6c8", fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={54} />
          <YAxis tick={{ fill: "#9aa6c8", fontSize: 11 }} />
          <Tooltip contentStyle={{ background: "#151b33", border: "1px solid #26304f", borderRadius: 8, color: "#e8ecf8" }} />
          <ReferenceLine y={0} stroke="#4a577d" />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Full" fill="#f4d58d" radius={[3, 3, 0, 0]} />
          <Bar dataKey="New" fill="#8fb4ff" radius={[3, 3, 0, 0]} />
          <Bar dataKey="Baseline" fill="#4a577d" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function EventStudy({ ins }) {
  const es = ins.event_study;
  const chart = es.offsets.map((o, i) => ({
    o, Full: es.full[i] === null ? null : +es.full[i].toFixed(4),
    New: es.new[i] === null ? null : +es.new[i].toFixed(4),
  }));
  return (
    <div className="card">
      <h4>Average path around the event (D = event day)</h4>
      <p className="hint">
        Mean cumulative move ({ins.unit}) of {ins.name} from 10 sessions before
        to 10 after each full moon (gold) and new moon (blue), re-based to the event day.
      </p>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={chart} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#26304f" />
          <XAxis dataKey="o" tick={{ fill: "#9aa6c8", fontSize: 11 }} />
          <YAxis tick={{ fill: "#9aa6c8", fontSize: 11 }} />
          <Tooltip contentStyle={{ background: "#151b33", border: "1px solid #26304f", borderRadius: 8, color: "#e8ecf8" }} />
          <ReferenceLine x={0} stroke="#f4d58d" strokeDasharray="4 4" />
          <ReferenceLine y={0} stroke="#4a577d" />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="Full" stroke="#f4d58d" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey="New" stroke="#8fb4ff" dot={false} strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ReversalPanel({ ins }) {
  const rv = ins.reversal.variants;
  const head = rv["start3"];
  return (
    <div className="card" style={{ gridColumn: "1 / -1" }}>
      <h4>The reversal hypothesis — does the full moon flip an existing trend?</h4>
      <p className="hint">
        For each event we measure the ~2-week trend ending 3 sessions before the
        full moon, then ask whether the move over the following window has the
        <i> opposite</i> sign (a reversal). If the folklore were right, the
        full-moon reversal rate would sit well above the everyday baseline.
      </p>
      <table>
        <thead>
          <tr>
            <th>Forward window</th><th>n</th>
            <th>Full moon</th><th>Baseline</th><th>New moon</th>
            <th>Δ vs base</th><th>p</th>
          </tr>
        </thead>
        <tbody>
          {REV_ORDER.map((fk) => {
            const v = rv[fk];
            const d = v.full_reversal_rate - v.baseline_reversal_rate;
            return (
              <tr key={fk}>
                <td>{v.label}</td>
                <td>{v.n}</td>
                <td>{fmt(v.full_reversal_rate, 1)}%</td>
                <td>{fmt(v.baseline_reversal_rate, 1)}%</td>
                <td>{fmt(v.new_reversal_rate, 1)}%</td>
                <td className={signCls(d)}>{d > 0 ? "+" : ""}{fmt(d, 1)} pp</td>
                <td className={pCls(v.p)}>{fmt(v.p)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint" style={{ marginTop: 16 }}>
        Stratified by strength of the prior trend (weak / moderate / strong
        terciles), full-moon reversal rate for the "{head.label}" window:
      </p>
      <div className="statgrid">
        {["weak", "moderate", "strong"].map((s) => (
          <div className="stat" key={s}>
            <div className="v">{fmt(head.full_by_strength[s], 1)}%</div>
            <div className="l">{s} trend · base {fmt(head.base_by_strength[s], 1)}%</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Instruments() {
  const [active, setActive] = useState(0);
  const ins = data.instruments[active];
  return (
    <div className="section" id="explore">
      <h3>Explore the evidence</h3>
      <h2>Instrument by instrument</h2>
      <p className="lead">
        Pick a market. Every number is computed from daily data over the span
        shown; the moon phases are computed astronomically (Meeus) and mapped to
        the nearest trading session.
      </p>
      <div className="tabs">
        {data.instruments.map((x, i) => (
          <button
            key={x.key}
            className={"tab" + (i === active ? " active" : "")}
            onClick={() => setActive(i)}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16, color: "var(--muted)", fontSize: 14 }}>
        <span className="pill">{ins.span[0]} → {ins.span[1]}</span>
        <span className="pill">{ins.n_days.toLocaleString()} sessions</span>
        <span className="pill">{ins.n_full} full moons</span>
        <span className="pill">measured in {ins.unit}</span>
      </div>
      <div className="grid">
        <WindowTable ins={ins} />
        <MeanBars ins={ins} />
        <EventStudy ins={ins} />
        <div className="card">
          <h4>What to make of it</h4>
          <p className="hint">Quick read of the strongest signals for {ins.name}.</p>
          <div className="kv"><span>Best (smallest p) window</span><span>{bestWindow(ins)}</span></div>
          <div className="kv"><span>Full-moon-day mean</span><span className={signCls(ins.windows.fm_day.full_mean)}>{fmt(ins.windows.fm_day.full_mean)} {ins.unit}</span></div>
          <div className="kv"><span>vs. baseline day</span><span>{fmt(ins.windows.fm_day.baseline_mean)} {ins.unit}</span></div>
          <div className="kv"><span>Full-moon-day win rate</span><span>{fmt(ins.windows.fm_day.full_win_rate, 1)}%</span></div>
          <div className="kv"><span>Any window significant?</span><span>{anySig(ins) ? "yes" : "no"}</span></div>
          <p className="note" style={{ marginTop: 16 }}>
            Interpretation: differences this small, at these p-values, are exactly
            what you would expect from chance alone given how many ways there are
            to slice the calendar.
          </p>
        </div>
        <ReversalPanel ins={ins} />
      </div>
    </div>
  );
}

function bestWindow(ins) {
  let best = null, bp = 2;
  for (const wk of WINDOW_ORDER) {
    if (ins.windows[wk].p_perm < bp) { bp = ins.windows[wk].p_perm; best = ins.windows[wk].label; }
  }
  return `${best} (p=${bp.toFixed(3)})`;
}
function anySig(ins) {
  return WINDOW_ORDER.some((wk) => ins.windows[wk].p_perm < SIG);
}

export default function Page() {
  return (
    <div className="wrap">
      <div className="hero">
        <div className="moon" />
        <h1>Does the full moon move the markets?</h1>
        <p className="sub">
          A 50-year statistical test of the oldest superstition in trading —
          across the S&P 500, the US dollar and 10-year Treasury yields.
        </p>
        <Verdict />
      </div>

      <div className="section">
        <h3>The question</h3>
        <h2>Folklore meets fifty years of data</h2>
        <p className="lead">
          Traders have long whispered that the full moon marks turning points —
          that a trend running into a full moon tends to reverse. We tested it
          properly. For every full moon since the 1970s we measured the market
          four ways the user asked for — the full-moon day itself, the three days
          <i> ending</i> on it, <i>starting</i> on it, and <i>centred</i> on it
          (plus a 5-day window) — and compared against an everyday baseline and a
          new-moon control. Then we tested the reversal idea directly.
        </p>
        <div className="statgrid" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
          <div className="stat"><div className="v">3</div><div className="l">instruments</div></div>
          <div className="stat"><div className="v">~1,670</div><div className="l">full moons tested</div></div>
          <div className="stat"><div className="v">4+1</div><div className="l">window definitions</div></div>
          <div className="stat"><div className="v">10k</div><div className="l">permutation draws / test</div></div>
        </div>
      </div>

      <Instruments />

      <div className="section">
        <h3>Method</h3>
        <h2>How this was built</h2>
        <ul className="clean">
          <li><b>Moon phases:</b> Full- and new-moon instants computed with Jean Meeus' algorithm (<i>Astronomical Algorithms</i>, ch. 49), converted to US Eastern time and mapped to the nearest trading session.</li>
          <li><b>Windows:</b> Returns are compounded (log) over each window; the 10-year yield is analysed as change in yield (basis points) rather than % return.</li>
          <li><b>Baseline:</b> the same window computed on <i>every</i> trading day, so window length and overlap are matched.</li>
          <li><b>Significance:</b> a Monte-Carlo permutation test (10,000 random pseudo-event sets) gives an empirical p-value robust to autocorrelation, plus a new-moon control (the Dichev–Janes / Yuan–Zheng–Zhu design).</li>
          <li><b>Reversal test:</b> prior trend = cumulative move over the 10 sessions ending 3 days before the full moon; a "reversal" is a forward window of the opposite sign; compared with baseline via a two-proportion z-test and stratified by trend strength.</li>
        </ul>
        <div className="note" style={{ marginTop: 18 }}>
          <b>Data windows differ by instrument</b> — S&P 500 daily 1970–2019, the
          trade-weighted US dollar index 1973–2025 (Fed major index spliced to the
          broad index in 2006, on returns), and the 10-year Treasury 1990–2022 —
          because these were the longest clean daily series reachable in this
          environment. Conclusions are unaffected; the null result is consistent
          across all three spans.
        </div>
      </div>

      <div className="section">
        <h3>Caveats</h3>
        <h2>Read before you trade on this</h2>
        <ul className="clean">
          <li><b>Multiple testing.</b> We ran dozens of tests. With that many looks, some p-value near 0.05 is expected by chance; none here even reached it.</li>
          <li><b>Absence of proof ≠ proof of absence.</b> A tiny real effect (a few basis points) could hide below the noise — but it would be far too small to trade after costs.</li>
          <li><b>Prior literature agrees.</b> Dichev & Janes (2003) and Yuan, Zheng & Zhu (2006) reported returns modestly lower around the full moon; subsequent studies found the effect fragile and largely gone out-of-sample. Our 50-year test lands on the skeptical side.</li>
          <li><b>Not investment advice.</b> This is a statistical curiosity, shared for fun and rigor.</li>
        </ul>
      </div>

      <div className="footer">
        <p>
          Built as a reproducible study: moon math + permutation statistics in
          Python, dashboard in Next.js. Data via public FRED/Yahoo-derived daily
          series. Dollar-index terminology follows the user's "DXY" request using
          the Fed trade-weighted dollar index as the long-history proxy.
        </p>
        <p>Generated {data.generated}. For entertainment and research — not investment advice.</p>
      </div>
    </div>
  );
}
