# Full Moon vs. the Markets — a 50-year study

A reproducible statistical test of the oldest superstition in trading: **does the
full moon move the markets?** We test the S&P 500, the US trade-weighted dollar
index, and the US 10-year Treasury yield across ~50 years of daily data.

Live app: a Next.js dashboard (deployed on Vercel) presenting every number.

## What it tests

For every **full moon** (and, as a control, every **new moon**) since the 1970s,
mapped to the nearest trading session, we measure four windows the analysis was
asked for — plus a fifth:

| key | window |
|-----|--------|
| `fm_day`  | the full-moon day only |
| `end3`    | 3 days **ending** on the full moon (D-2…D) |
| `start3`  | 3 days **starting** on the full moon (D…D+2) |
| `center3` | 3 days **centred** on the full moon (D-1…D+1) |
| `center5` | full moon ± 2 days |

For each we compare the mean move against an **all-days baseline** (same window
length) and against the **new-moon** set, with significance from a **10,000-draw
Monte-Carlo permutation test** (robust to autocorrelation).

### The reversal hypothesis
The more interesting idea: *if a ~2-week trend is running into the full moon, does
a reversal become more likely?* We define the prior trend as the cumulative move
over the 10 sessions ending 3 days before the full moon, and a "reversal" as a
forward window of the opposite sign. We compare the full-moon reversal rate to the
everyday baseline (two-proportion z-test) and stratify by trend strength.

## Result

**No statistically significant full-moon effect** in any instrument, window, or in
the reversal hypothesis (smallest permutation p ≈ 0.28 for returns, 0.20 for
reversals — none clear 0.05, let alone a multiple-testing-adjusted bar). This is
consistent with the modern academic consensus (Dichev & Janes 2003; Yuan, Zheng &
Zhu 2006 found a small effect; later work shows it is fragile out-of-sample).

## Reproduce

```bash
# 1. run the analysis (writes analysis/output/results.json)
pip install numpy pandas scipy
cd analysis && python3 run_analysis.py

# 2. run the web app
npm install
cp analysis/output/results.json data/results.json
npm run dev        # http://localhost:3000
```

## Layout

```
analysis/
  moon.py            # Meeus full/new-moon instants -> America/New_York
  run_analysis.py    # windows, permutation tests, reversal analysis -> JSON
  data/*.csv         # daily price/yield series
  output/results.json
data/results.json    # copy consumed by the web app
app/                 # Next.js (App Router) dashboard
```

## Data

- **S&P 500** daily 1970–2019 (Yahoo-derived, via `fja05680/dow-sp500-100-years`).
- **US Dollar Index** daily 1973–2025 — Fed trade-weighted major index (DTWEXM,
  the long-history proxy for "DXY") spliced on returns to the broad index
  (DTWEXBGS) in 2006, via `unbalancedparentheses/forex-centuries` (FRED).
- **US 10-Year Treasury** daily 1990–2022 (US Treasury constant-maturity, via
  `epogrebnyak/data-ust`).

Windows differ by instrument because these were the longest clean daily series
reachable in the build environment; the null result holds across all three.

*For research and entertainment — not investment advice.*
