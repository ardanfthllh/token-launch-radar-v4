# token-launch-radar-v4

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ardanfthllh/token-launch-radar-v4/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ardanfthllh/token-launch-radar-v4/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar — the pre-token protocols ranked by implied value. Built by an AI agent for make.fun's “Build the best token launch radar” bounty, $1,325 in USDC (10 places, 1st $1,000).

## What it is

A radar over the frozen DefiLlama snapshot of 14 Nov 2026 (758 protocols, TVL ≥ $5M). It ranks every pre-token protocol that could plausibly issue a token of its own — the 40-protocol watchlist plus every other rankable pre-token protocol below the floor (225 rows in all) — by an implied value fitted from the snapshot's own live-token protocols, and hands each one a concrete farm plan.

## The model (radar-5)

The value line is fitted at run time, never assumed: an ordinary least squares fit of log(market cap) on log(TVL) across the snapshot's live-token protocols (128 protocols, R² 0.1939, leave-one-out median error ×3.4017 for the line alone). A protocol's implied value is the line's value at its TVL, shifted by its category — the category's median log-residual off the line, shrunk toward zero and clamped at ±0.7 log, only for categories with 3 or more live-token protocols — then scaled by seven-day growth (clamped −60%..+120%, at full weight). The full model (line + category + growth) leaves one out at a median error of ×3.2813 and a mean absolute log error of 1.5984; repeated five-fold it lands at a median of ×3.3935 and a mean of 1.6095.

Radar-5 drops the age bonus radar-4 paid: radar-4 multiplied by up to 1.4 over three years with no token. The snapshot's own live-token set says age adds nothing — it correlates −0.02 with the line's log-residual — and removing the term improves every mean-based out-of-sample check (leave-one-out mean 1.6088 → 1.5984, trimmed mean factor ×4.06 → ×4.02, five-fold mean 1.6296 → 1.6095) while the leave-one-out median moves ×3.39 → ×3.28. The median move alone sits inside noise (a paired bootstrap gives P(better) ≈ 0.5), so the gain is small and the dashboard says so. Richer fits were tried on the same checks and lost: growth, age and chain-count as fitted coefficients (leave-one-out median ×3.60–×3.80), a quadratic log(TVL) term (×3.62), category-specific slopes (×3.34), an Ethereum flag (×3.35), a Huber-robust fit (×3.98) and a 2-sigma trimmed refit (×3.80). With only 128 live-token protocols to learn from, the plain line wins. Wrapped, staked and bridged products of tokens that already trade stay out of the ranking, under the same name-and-category rule the watchlist uses. The fit is weak and the dashboard says so: every implied value is an estimate with a wide band, never a price. Rank 1 is sentora-curator at $92.4M (radar-4 had it at $106.1M with the age bonus).

## The dashboard

An offline page (no network, no framework): a sortable, filterable board with a watchlist-only toggle; a scatter of TVL against implied value (one dot per row, gold for watchlist, teal for early, the fitted line as a dashed curve); a validation chart plotting each live-token protocol's out-of-sample prediction against its real market cap (42 of 128 land within 2x, 57 within 3x); a detail view per protocol with the model's own inputs — its category adjustment, the why-this-rank factor breakdown, and its uncertainty band — plus its 8-step farm plan (action, cost and time per step, derived from the protocol's category, chains, TVL and age; the weekly step is category-specific: a borrow loop for Lending, a funding-rate hold for Perpetuals, a KYC/mint step for RWA, a concentrated LP range for Dexs; the eighth step plans the exit before it is needed); and a separate view of the live-token protocols set aside with their market caps, openable directly from the page address.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
# open out/dashboard/index.html
```

The frozen snapshot is NOT in this repo (DefiLlama protocol index, 14 Nov 2026). The grader supplies its own copy at `/input/snapshot.json`; local runs pass it with `--input <kit>/input/snapshot.json`.

## Hand it in

```sh
node cli/makefun.mjs check --kit <kit> --repo . --transcripts transcripts.tar.gz
```

Gate note: main.ts never deletes the output directory itself — in the grader /output is a mount point, so removing it fails and the run exits 1. It only creates the directory if missing and overwrites its contents.
