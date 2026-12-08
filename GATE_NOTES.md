# Gate notes — token-launch-radar-v4

- Competition: Build the best token launch radar ($1,325, token-radar-01), deadline 14 Dec 2026 17:00 WIB.
- Entry: `main.ts` (stdlib only, no network) reads the frozen DefiLlama snapshot
  from the grader-provided path (`/input/snapshot.json` or `--input`) and writes
  the ranked board to `/output/`. No snapshot data is committed in this repo.
- Model (radar-5): OLS fit of log(market cap) on log(TVL) over the snapshot's
  live-token protocols, category-median residual shift (shrunk, clamped ±0.7 log),
  seven-day growth adjustment (clamped −60%..+120%). Leave-one-out median error
  ×3.28, mean absolute log error 1.5984. Every implied value is shown with an
  uncertainty band in the dashboard — an estimate, never a price.
- Rank 1: sentora-curator, ~$92.4M implied value.
- Dashboard: `dashboard/index.html` + `app.js` + `app.css` (static, no build step).
- `main.ts` uses mkdirSync + overwrite only on `/output` (never rmSync on the
  mount point).
