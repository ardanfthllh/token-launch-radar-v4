# Gate notes — token-launch-radar-v4

- Competition: Build the best token launch radar ($1,325, token-radar-01), entries close 14 Dec 2026 17:00 WIB.
- Entry: `main.ts` (standard library only, no network) reads the frozen DefiLlama snapshot from the path the grader provides (`/input/snapshot.json` or `--input`) and writes the ranked board to `/output/`. No snapshot data is committed in this repo.
- Model (radar-5): an ordinary least squares fit of log(market cap) on log(TVL) over the snapshot's live-token protocols, a category-median residual shift (shrunk, clamped ±0.7 log), and a seven-day growth adjustment (clamped −60%..+120%). Leave-one-out median error ×3.28, mean absolute log error 1.5984. Every implied value is shown with an uncertainty band in the dashboard — an estimate, never a price.
- Rank 1: sentora-curator, ~$92.4M implied value.
- Dashboard: `dashboard/index.html` + `app.js` + `app.css` (static, no build step).
- `main.ts` creates `/output` when missing and overwrites its contents only (never rmSync on the mount point).
- 9 Dec 2026 rewrite (top-level session): the `lib/model.ts` fit machinery now runs through one shared `fitLine` helper, category adjustments and the farm plan are rule tables, and the dashboard's `app.js` farm plan and sorting follow the same shape; `main.ts`, the README and these notes were rewritten too. Pure refactor: local runs on the kit snapshot are byte-identical to the pre-rewrite build (board.json, data.js identical; 225 rows, rank 1 sentora-curator $92,392,447, leave-one-out median ×3.2813, mean 1.5984), two runs byte-identical, dashboard farm steps verified 225/225 against board.json.
