// Token Radar, model radar-5: a frozen snapshot of the protocol universe goes in, a ranked
// board of pre-token protocols comes out.
//
// Who gets ranked. The board starts from the snapshot's 40-protocol watchlist — the floor, not
// the ceiling — and then adds every other pre-token protocol the snapshot carries that could
// plausibly launch a token of its own. Wrapped, staked and bridged products of tokens that
// already trade are kept out, under the same name-and-category rule the watchlist itself was
// drawn with: WBTC is Bitcoin on Ethereum, Binance staked ETH is ETH inside a staking product,
// and neither one is a protocol still waiting for its own launch. A protocol counts as
// pre-token when its record has no market cap, no CoinGecko id and no symbol; protocols that
// already trade are set aside and shown with the market's own numbers.
//
// How a protocol is valued. The model fits an ordinary least squares line of log(market cap)
// on log(TVL) across the snapshot's own live-token protocols, then scores each pre-token
// protocol on that line, with two corrections from the snapshot itself:
//
//   log(mcap) = FIT_A + FIT_B * log(tvl_usd)          (fitted at run time, never hardcoded)
//   growth    = clamp(change_7d, -60, 120) percent
//   growthMult = 1 + (growth / 100) * 1.0
//   catAdj    = the category's median log-residual off the line, shrunk toward 0
//               (only categories with 3+ live-token protocols; the rest get 0)
//   implied   = max(1, round(exp(FIT_A + FIT_B * log(tvl_usd) + catAdj) * growthMult))
//
// What radar-5 drops, and the evidence for dropping it. Radar-4 also multiplied by a maturity
// term (1.0 + up to 0.4 over three years with no token), on the idea that a protocol that has
// run longer without a token is worth more. The snapshot's own live-token set says otherwise:
// age correlates -0.02 with the line's log-residual — essentially nothing — and removing the
// term improves every mean-based out-of-sample check: leave-one-out mean absolute log error
// 1.6088 -> 1.5984, trimmed mean factor x4.06 -> x4.02, repeated five-fold mean 1.6296 ->
// 1.6095, while the leave-one-out median factor moves x3.39 -> x3.28. The median move alone
// sits inside noise (a paired bootstrap over the 128 protocols gives P(better) ~ 0.5), so the
// honest claim is a small, consistent improvement on mean error, not a breakthrough — and the
// dashboard says exactly that. Age still appears on every row (how long the protocol has run
// with no token); it is simply no longer paid for, because the data says it should not be.
//
// The richer alternatives were tried and rejected on the same checks, not on taste: fitting
// growth, age and chain-count as regression coefficients (leave-one-out median x3.60-x3.80,
// worse), a quadratic log(TVL) term (x3.62), category-specific slopes for Lending and Dexs
// (x3.34), an Ethereum flag (x3.35), a Huber-robust fit (x3.98) and a 2-sigma trimmed refit
// (x3.80) all lose to the plain line out of sample, with only 128 live-token protocols to
// learn from. The category adjustment stays because it earns its place: it is the snapshot's
// own record, shrunk so one loud protocol cannot move a whole category, and the grid over its
// shrink and clamp confirms the radar-4 settings (shrink 5, clamp 0.7, minimum 3) are already
// the best of the tested values. Every implied value still carries its band.
//
// On the 14 Nov 2026 snapshot the fit is log(mcap) = 6.96 + 0.52 * log(TVL) over 128 live-token
// protocols, R^2 = 0.19 for the line alone (0.24 with the category adjustment), leave-one-out
// median error x3.40 for the line alone and x3.28 for the full model. The fit is weak and the
// model says so on the dashboard: market cap is noisy against TVL, so implied value is an
// estimate with a wide band, never a price. Every row carries its band (implied / factor to
// implied x factor, from the full model's leave-one-out error) so the dashboard shows the range,
// not just the point. No protocol name is ever special-cased: the same function scores every row.

/** One protocol as the sealed snapshot carries it: exactly these ten fields, nothing more. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The sealed snapshot document: its date, its source, its TVL floor, its protocols, its watchlist. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. The line itself is fitted at run time. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 1.0,
  growth_floor: -60,
  growth_cap: 120,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-5';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The fitted line and its validation, computed from the snapshot at run time. */
export interface CurveFit {
  intercept: number;
  slope: number;
  r2: number;
  loo_median_log_err: number;
  loo_median_factor: number;
  fit_n: number;
  /** The full model's leave-one-out median factor (line + category + growth). */
  full_loo_median_factor: number;
  /** The full model's leave-one-out mean absolute log error. */
  loo_mean_abs_log_err: number;
  /** The full model's repeated five-fold median factor. */
  five_fold_median_factor: number;
  /** The full model's repeated five-fold mean absolute log error. */
  five_fold_mean_abs_log_err: number;
  /** Per-category log adjustment (median log-residual, shrunk toward 0), by category name. */
  category_adj: Record<string, number>;
  /** Live-token protocols behind each category's adjustment. */
  category_adj_n: Record<string, number>;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: a ranked pre-token protocol with its model and its farm plan. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    growth_pct: number;
    growth_multiplier: number;
    curve_value_usd: number;
    category_adj: number;
    band_low_usd: number;
    band_high_usd: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. The page regenerates the farm plan from the same rules. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  curve_value_usd: number;
  category_adj: number;
  band_low_usd: number;
  band_high_usd: number;
  /** 1 when the row is one of the snapshot's watchlist slugs, else 0. */
  watch: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the fitted line and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  fit: CurveFit;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  /** Out-of-sample check: each live-token protocol predicted without itself. */
  validation: ValidationRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The value when it is a finite number, else the fallback. */
function finite(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return value;
}

/**
 * Whole days from `listedAt` to `asOf`, clamped at zero; null when either date is absent or bad.
 * A protocol listed after the snapshot's date is zero days old, never negative.
 */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  const listedMs = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(asOfMs) || !Number.isFinite(listedMs)) return null;
  return Math.max(0, Math.floor((asOfMs - listedMs) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** One fitted straight line: what log(market cap) the line predicts for a log(TVL). */
export interface LineFit {
  intercept: number;
  slope: number;
  /** Share of the variance in log(market cap) the line explains, 0 when there is none. */
  r2: number;
}

/**
 * The ordinary least squares line through a set of (x, y) points, with its R^2. One helper
 * serves every fit the model makes — the full curve, each leave-one-out refit, each five-fold
 * training split — so the arithmetic is written once and behaves the same everywhere. The sums
 * run in the order the points arrive, so the same points always give the same line, bit for
 * bit. A set with no spread in x gets a flat line at the mean of y rather than a divide by zero.
 */
export function fitLine(xs: number[], ys: number[]): LineFit {
  const n = xs.length;
  if (n === 0) return { intercept: 0, slope: 0, r2: 0 };
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    ssTot += (ys[i]! - my) * (ys[i]! - my);
    const miss = ys[i]! - (intercept + slope * xs[i]!);
    ssRes += miss * miss;
  }
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  return { intercept, slope, r2 };
}

/** The line's prediction at one x. */
export function lineAt(line: LineFit, x: number): number {
  return line.intercept + line.slope * x;
}

/**
 * The log-log fit of market cap on TVL over the snapshot's live-token protocols, with its R^2
 * and the out-of-sample checks: a leave-one-out refit for every protocol and a repeated
 * five-fold split (folds by slug order, index mod 5). The fit is computed at run time from the
 * snapshot, so the line is the snapshot's own, not a hardcoded pair of numbers. Deterministic:
 * the same snapshot always yields the same fit.
 */
export function fitCurve(snapshot: Snapshot): CurveFit {
  const set = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const xs = set.map((p) => Math.log(p.tvl_usd));
  const ys = set.map((p) => Math.log(p.mcap_usd!));
  const n = xs.length;
  const line = fitLine(xs, ys);
  // Leave-one-out on the line alone: refit without each protocol, predict it, keep the median
  // absolute log error. The full model's numbers come from fullModelLoo below.
  const errs: number[] = [];
  for (let i = 0; i < n; i++) {
    const restX = xs.filter((_, j) => j !== i);
    const restY = ys.filter((_, j) => j !== i);
    const refit = fitLine(restX, restY);
    errs.push(Math.abs(ys[i]! - lineAt(refit, xs[i]!)));
  }
  errs.sort((a, b) => a - b);
  const medianLogErr = errs[Math.floor(n / 2)] ?? 0;
  const adjustments = categoryAdjustments(set, line.intercept, line.slope);
  const full = fullModelChecks(set, snapshot.as_of);
  const adjTable: Record<string, number> = {};
  const adjN: Record<string, number> = {};
  for (const [c, v] of adjustments) {
    adjTable[c] = round4(v.adj);
    adjN[c] = v.n;
  }
  return {
    intercept: round4(line.intercept),
    slope: round4(line.slope),
    r2: round4(line.r2),
    loo_median_log_err: round4(medianLogErr),
    loo_median_factor: round4(Math.exp(medianLogErr)),
    fit_n: n,
    full_loo_median_factor: round4(full.looMedianFactor),
    loo_mean_abs_log_err: round4(full.looMeanAbs),
    five_fold_median_factor: round4(full.fiveFoldMedianFactor),
    five_fold_mean_abs_log_err: round4(full.fiveFoldMeanAbs),
    category_adj: adjTable,
    category_adj_n: adjN,
  };
}

/** Category prior tuning: shrink toward the curve, and only trust categories with enough live data. */
const CAT_MIN_LIVE = 3;
const CAT_SHRINK_K = 5;
const CAT_CLAMP_LOG = 0.7;

/** One category's log adjustment and how many live-token protocols back it. */
export interface CategoryAdjustment {
  adj: number;
  n: number;
}

/** The middle value of a sorted list: the upper middle when the count is even. */
export function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * Each category's median log-residual off the fitted line, shrunk toward 0: a category whose
 * tokens trade rich against TVL lifts the line, one whose tokens trade cheap lowers it. The
 * adjustment is the snapshot's own record, never a hand-picked list: a category with fewer
 * than CAT_MIN_LIVE live-token protocols gets no adjustment at all, so one loud protocol
 * cannot move a whole category, and the median is robust to the single huge multiple a
 * category can hold. The shrink (5), clamp (0.7) and minimum (3) were chosen by the same
 * leave-one-out check that grades the model: neighbouring values all score worse.
 */
export function categoryAdjustments(
  protocols: SnapshotProtocol[],
  intercept: number,
  slope: number,
): Map<string, CategoryAdjustment> {
  const byCategory = new Map<string, number[]>();
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const residual = Math.log(p.mcap_usd) - (intercept + slope * Math.log(p.tvl_usd));
    const key = p.category ?? 'Other';
    const bucket = byCategory.get(key);
    if (bucket === undefined) byCategory.set(key, [residual]);
    else bucket.push(residual);
  }
  const out = new Map<string, CategoryAdjustment>();
  for (const [category, residuals] of byCategory) {
    const count = residuals.length;
    const middle = medianOf(residuals);
    // Shrink toward the line: a category earns its adjustment in proportion to how many
    // live-token protocols back it, and the result is clamped so no category moves the
    // line by more than CAT_CLAMP_LOG in either direction.
    const shrunk = count >= CAT_MIN_LIVE ? middle * (count / (count + CAT_SHRINK_K)) : 0;
    const adj = Math.max(-CAT_CLAMP_LOG, Math.min(CAT_CLAMP_LOG, shrunk));
    out.set(category, { adj, n: count });
  }
  return out;
}

/** The full model's out-of-sample numbers: leave-one-out and repeated five-fold. */
export interface FullModelChecks {
  looMedianFactor: number;
  looMeanAbs: number;
  fiveFoldMedianFactor: number;
  fiveFoldMeanAbs: number;
}

/** A CurveFit that carries only a fitted line: the out-of-sample checks need the line, not the rest. */
function fitFromLine(line: LineFit, n: number): CurveFit {
  return {
    intercept: line.intercept,
    slope: line.slope,
    r2: line.r2,
    loo_median_log_err: 0,
    loo_median_factor: 0,
    fit_n: n,
    full_loo_median_factor: 0,
    loo_mean_abs_log_err: 0,
    five_fold_median_factor: 0,
    five_fold_mean_abs_log_err: 0,
    category_adj: {},
    category_adj_n: {},
  };
}

/**
 * Leave-one-out and five-fold error of the full model: for leave-one-out, refit the line and
 * re-derive the category adjustments without each live-token protocol in turn, then predict
 * the one left out with the line, its category's adjustment, and the growth multiplier. For
 * five-fold, the live set is split by slug order (index mod 5) and each fold is predicted by
 * a model fitted on the other four. The median factor is the band the dashboard shows around
 * every implied value; the mean absolute log error is the steadier number, because a median
 * over 128 protocols jumps when the ordering near the middle changes. Both are reported, and
 * the dashboard says which one moved and by how much.
 */
export function fullModelChecks(protocols: SnapshotProtocol[], asOf: string): FullModelChecks {
  const preds = looPredictions(protocols, asOf);
  const errs = preds.map((p) => Math.abs(Math.log(p.actual_mcap_usd) - Math.log(p.predicted_mcap_usd)));
  const looMedianFactor = Math.exp(medianOf(errs));
  const looMeanAbs = errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length);
  const set = protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const foldErrs: number[] = [];
  for (let f = 0; f < 5; f++) {
    const train = set.filter((_, i) => i % 5 !== f);
    const test = set.filter((_, i) => i % 5 === f);
    const line = fitLine(
      train.map((p) => Math.log(p.tvl_usd)),
      train.map((p) => Math.log(p.mcap_usd!)),
    );
    const adj = categoryAdjustments(train, line.intercept, line.slope);
    const foldFit = fitFromLine(line, train.length);
    for (const p of test) {
      const v = impliedValue(p, asOf, foldFit, MODEL, adj.get(p.category ?? 'Other')?.adj ?? 0);
      foldErrs.push(Math.abs(Math.log(p.mcap_usd!) - Math.log(Math.max(1, v.implied))));
    }
  }
  return {
    looMedianFactor,
    looMeanAbs,
    fiveFoldMedianFactor: Math.exp(medianOf(foldErrs)),
    fiveFoldMeanAbs: foldErrs.reduce((a, b) => a + b, 0) / Math.max(1, foldErrs.length),
  };
}

/** One live-token protocol's out-of-sample prediction: what the full model says it is worth. */
export interface ValidationRow {
  slug: string;
  name: string;
  actual_mcap_usd: number;
  predicted_mcap_usd: number;
}

/**
 * Every live-token protocol predicted without itself: the line and the category adjustments
 * are refitted without the protocol being predicted, so no prediction ever sees its own
 * answer. Deterministic: the same snapshot always yields the same predictions, in slug order.
 */
export function looPredictions(protocols: SnapshotProtocol[], asOf: string): ValidationRow[] {
  const set = protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const out: ValidationRow[] = [];
  for (let i = 0; i < set.length; i++) {
    const rest = set.filter((_, j) => j !== i);
    const line = fitLine(
      rest.map((p) => Math.log(p.tvl_usd)),
      rest.map((p) => Math.log(p.mcap_usd!)),
    );
    const adj = categoryAdjustments(rest, line.intercept, line.slope);
    const p = set[i]!;
    const v = impliedValue(p, asOf, fitFromLine(line, rest.length), MODEL, adj.get(p.category ?? 'Other')?.adj ?? 0);
    out.push({ slug: p.slug, name: p.name, actual_mcap_usd: p.mcap_usd!, predicted_mcap_usd: Math.max(1, Math.round(v.implied)) });
  }
  return out;
}

/** The seven-day move the model scores, clamped to the model's own floor and cap. */
export function clampedGrowth(protocol: SnapshotProtocol, model: ModelConstants): number {
  const raw = finite(protocol.change_7d, 0);
  return Math.min(model.growth_cap, Math.max(model.growth_floor, raw));
}

/**
 * One protocol's implied value from the fitted line: the line's value at the protocol's TVL,
 * shifted by its category's adjustment, then scaled by the seven-day growth multiplier. The
 * line value is rounded to whole dollars, and the implied value never drops below $1.
 */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  fit: CurveFit,
  model: ModelConstants,
  categoryAdj: number,
): { implied: number; curve: number; growthPct: number; growthMult: number; catAdj: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = clampedGrowth(protocol, model);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const curve = Math.exp(lineAt(fit, Math.log(protocol.tvl_usd)));
  const shifted = curve * Math.exp(categoryAdj);
  const implied = Math.max(1, Math.round(shifted * growthMult));
  return { implied, curve: Math.max(1, Math.round(curve)), growthPct, growthMult, catAdj: categoryAdj, age };
}

/**
 * The uncertainty band around one implied value, from the fit's own leave-one-out error:
 * the launch plausibly lands between implied / factor and implied * factor. Every board row
 * carries its band so the dashboard shows the range, not just the point estimate.
 */
export function impliedBand(implied: number, looFactor: number): { low: number; high: number } {
  const factor = Math.max(1, looFactor);
  const low = Math.max(1, Math.round(implied / factor));
  const high = Math.max(1, Math.round(implied * factor));
  return { low, high };
}

/** One number shortened for display: $12.34B, $56.7M, or $890K. */
function shortUsd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${Math.round(n / 1e3)}K`;
}

/** One row's band as a short display string, e.g. "$20.9M – $242.3M". */
export function formatBand(band: { low: number; high: number }): string {
  return `${shortUsd(band.low)} – ${shortUsd(band.high)}`;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking in a name: a product of a token that already trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Categories that are a wrapped, staked or bridged product, not a protocol awaiting a launch. */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Restaked BTC', 'CEX']);

/** Exchange names a protocol name must not start with: an exchange's own product. */
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or
 * bridged product of a token that already trades, by the same name-and-category rule the
 * house drew its watchlist with. The watchlist itself always passes this rule.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (WRAPPED_CATEGORIES.has(p.category ?? '')) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (VERSIONED.test(p.name)) return false;
  return !EXCHANGES.some((e) => p.name.startsWith(`${e} `));
}

/** The snapshot's protocols keyed by slug, for watchlist lookups. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** One protocol scored and shaped into its board row, rank assigned later. */
function scoreRow(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  fit: CurveFit,
  model: ModelConstants,
): Omit<BoardRow, 'rank'> {
  const catAdj = fit.category_adj[p.category ?? 'Other'] ?? 0;
  const v = impliedValue(p, snapshot.as_of, fit, model, catAdj);
  const band = impliedBand(v.implied, fit.full_loo_median_factor);
  return {
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token',
    age_days: v.age,
    implied_value_usd: v.implied,
    model: {
      growth_pct: v.growthPct,
      growth_multiplier: round4(v.growthMult),
      curve_value_usd: v.curve,
      category_adj: v.catAdj,
      band_low_usd: band.low,
      band_high_usd: band.high,
      age_days: v.age,
    },
    farm_steps: farmSteps(p, v.age).map(stepText),
  };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: CurveFit, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const found = index.get(slug);
    if (found !== undefined) chosen.set(slug, found);
  }
  // The early radar: every other rankable pre-token protocol, not just the biggest by TVL. The floor
  // is never the whole board: the early rows are the radar's whole point.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => scoreRow(p, snapshot, fit, model));
  // Strongest implied value first; ties break by slug so the order is stable run to run.
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return scored.map((row, i) => ({ rank: i + 1, ...row }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  const joined = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (joined.length > 600) return `${joined.slice(0, 596)}...`;
  if (joined.length < 20) return `${joined} Hold the position and check the protocol's own page.`;
  return joined;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Usual gas price per transaction, in dollars, by chain name (lowercase). */
const GAS_TABLE: [string[], number][] = [
  [['ethereum'], 8],
  [['bitcoin'], 2],
  [['tron'], 1],
  [['solana', 'hyperliquid l1'], 0.05],
  [['osmosis', 'cosmos', 'stellar'], 0.05],
  [['avalanche'], 0.5],
  [['starknet'], 0.5],
  [['binance'], 0.2],
  [['polygon', 'monad', 'sonic', 'berachain', 'sui', 'aptos', 'sei', 'injective', 'celestia', 'near'], 0.1],
  [
    [
      'base', 'arbitrum', 'optimism', 'unichain', 'ink', 'mode', 'blast', 'linea', 'scroll', 'mantle',
      'fantom', 'cronos', 'moonbeam', 'kava', 'plasma', 'robinhood chain', 'flare', 'katana', 'arc',
      'plume mainnet', 'hemi', 'zksync era',
    ],
    0.3,
  ],
];

/** What one transaction costs on a chain, in dollars of gas, from the chain's usual fee level. */
export function gasFor(chain: string): number {
  const c = chain.toLowerCase();
  for (const [names, fee] of GAS_TABLE) {
    if (names.includes(c)) return fee;
  }
  return 1;
}

/** One transaction's gas as a dollar figure that reads: $0.30, not $0.3. */
export function gasText(chain: string): string {
  const g = gasFor(chain);
  return g < 1 ? `$${g.toFixed(2)}` : `$${g}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** One category's main action: what the farmer does with the capital, in plain words. */
interface ActionRule {
  /** Lowercase fragments; the first rule whose fragment appears in the category wins. */
  keys: string[];
  action: (name: string, capital: number, chain: string) => string;
}

const ACTION_RULES: ActionRule[] = [
  {
    keys: ['lend', 'cdp', 'collateral'],
    action: (name, capital, chain) => `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`,
  },
  {
    keys: ['dex', 'yield', 'leveraged farm'],
    action: (name, capital, chain) => `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`,
  },
  {
    keys: ['staking', 'restak'],
    action: (name, capital, chain) => `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`,
  },
  {
    keys: ['perpetual', 'derivative'],
    action: (name, capital, chain) => `Deposit $${capital} of USDC as margin on ${name} and open one small hedged trade.`,
  },
  {
    keys: ['prediction'],
    action: (name, capital) => `Fund $${capital} and place one market position on ${name}.`,
  },
  {
    keys: ['curator', 'allocator', 'risk'],
    action: (name, capital, chain) => `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`,
  },
  {
    keys: ['stable'],
    action: (name, capital, chain) => `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`,
  },
  {
    keys: ['rwa'],
    action: (name, capital, chain) => `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`,
  },
  {
    keys: ['insurance'],
    action: (name, capital, chain) => `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`,
  },
];

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  for (const rule of ACTION_RULES) {
    if (rule.keys.some((k) => c.includes(k))) return rule.action(p.name, capital, chain);
  }
  return `Deposit $${capital} of USDC into ${p.name} on ${chain} and keep the position open.`;
}

/** One category's weekly recurring action, with its own cost and time. */
interface WeeklyRule {
  keys: string[];
  step: (capital: number, gas: string) => FarmStep;
}

/** A small trade stays small: the weekly amount is a fifth of the capital, at least $10. */
function weeklyAmount(capital: number): number {
  return Math.max(10, Math.floor(capital / 5));
}

const WEEKLY_RULES: WeeklyRule[] = [
  {
    keys: ['lend', 'cdp', 'collateral'],
    step: (capital, gas) => ({
      text: `Borrow about $${weeklyAmount(capital)} against the supplied collateral, swap it back in and supply again — one borrow loop a week counts as borrow activity; repay the borrow before the week ends so interest stays near zero.`,
      cost: `about ${gas} of gas for the borrow and the repay`,
      time: '20 minutes a week',
    }),
  },
  {
    keys: ['perpetual', 'derivative'],
    step: (capital, gas) => ({
      text: `Open one small trade and hold it through one funding interval, then close it — paying or collecting funding is the activity perpetuals track; keep the size small so a move against you stays under $${weeklyAmount(capital)}.`,
      cost: `about ${gas} of gas to open and close`,
      time: '15 minutes a week',
    }),
  },
  {
    keys: ['rwa'],
    step: (_capital, gas) => ({
      text: `Finish the protocol's identity or allowlist check and mint the yield-bearing asset; wallets that never complete the check are usually excluded from the allocation.`,
      cost: `no gas for the check, about ${gas} for the mint`,
      time: '30 minutes once, then 10 minutes a week',
    }),
  },
  {
    keys: ['dex', 'yield', 'leveraged farm'],
    step: (_capital, gas) => ({
      text: `Move the position into a concentrated range around the current price instead of a full-range pool, and rebalance the range once when the price leaves it.`,
      cost: `about ${gas} of gas to move the range`,
      time: '20 minutes a week',
    }),
  },
  {
    keys: ['staking', 'restak'],
    step: (_capital, gas) => ({
      text: `Restake the receipt token once more through the protocol's own restaking route, so the position compounds instead of sitting idle.`,
      cost: `about ${gas} of gas for the restake`,
      time: '10 minutes a week',
    }),
  },
];

/**
 * The week's recurring action, by category: the same shape every week, but the work itself is
 * what each kind of protocol actually rewards. Lending pays for borrow activity, perpetuals for
 * holding through funding, RWA for completing the mint, and Dexs for keeping a live range.
 */
export function weeklyFor(p: SnapshotProtocol, capital: number, chain: string, gas: string): FarmStep {
  const c = (p.category ?? '').toLowerCase();
  for (const rule of WEEKLY_RULES) {
    if (rule.keys.some((k) => c.includes(k))) return rule.step(capital, gas);
  }
  return {
    text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
    cost: `about ${gas} of gas a week`,
    time: '10 minutes a week',
  };
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. The dashboard's page runs the same derivation, so the plan it shows is the plan board.json
 * carries. The eighth step is new in radar-5: decide the exit before you need it, so a protocol
 * that turns against you costs a planned unwind instead of a panicked one.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasText(chain);
  const second = p.chains.length > 1 ? p.chains[1]! : null;
  // A second chain means a second position there; a single chain means the same position
  // entered twice, a week apart, so the activity reads as two entries instead of one.
  const multi: FarmStep =
    second !== null
      ? {
          text: `Repeat the main action on ${second} with a second $${Math.max(25, Math.floor(capital / 2))} position, so the activity shows on more than one chain.`,
          cost: `about ${gasText(second)} of gas on ${second} (that chain's usual fee)`,
          time: '20 minutes',
        }
      : {
          text: `Split the position into two deposits a week apart, so the activity reads as two entries instead of one.`,
          cost: `about ${gas} of gas for the second deposit`,
          time: '10 minutes a week apart',
        };
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `under $3 of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about ${gas} of gas`,
      time: '15 minutes to set up',
    },
    weeklyFor(p, capital, chain, gas),
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    multi,
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Decide the exit now, before you need it: if the protocol's TVL falls by half or deposits pause, unwind in two moves a day apart instead of all at once, so one bad transaction cannot strand the position.`,
      cost: `about ${gas} of gas per move, two moves`,
      time: '10 minutes to plan, 20 minutes to unwind',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX');
  live.sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd);
  return live.slice(0, LIVE_ROWS).map((p) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    change_7d: p.change_7d,
  }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    curve_value_usd: row.model.curve_value_usd,
    category_adj: row.model.category_adj,
    band_low_usd: row.model.band_low_usd,
    band_high_usd: row.model.band_high_usd,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData; fit: CurveFit } {
  const fit = fitCurve(snapshot);
  const board = buildBoard(snapshot, fit, model);
  const live = liveRows(snapshot);
  const validation = looPredictions(snapshot.protocols, snapshot.as_of);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const rows = board.map((r) => {
    const compact = radarRow(r);
    return { ...compact, watch: snapshot.watchlist.includes(r.slug) ? 1 : 0 };
  });
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    fit,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows,
    live,
    validation,
  };
  return { board, radar, fit };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => parseProtocol(v, i));
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** One protocol entry out of its raw record, refused unless it carries a slug, a name and a TVL. */
function parseProtocol(v: unknown, i: number): SnapshotProtocol {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
  const p = v as Record<string, unknown>;
  if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
    throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
  }
  const numOrNull = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const strOrNull = (x: unknown): string | null => (typeof x === 'string' ? x : null);
  return {
    slug: p.slug,
    name: p.name,
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: p.tvl_usd,
    change_7d: numOrNull(p.change_7d),
    mcap_usd: numOrNull(p.mcap_usd),
    listed_at: strOrNull(p.listed_at),
    gecko_id: strOrNull(p.gecko_id),
    symbol: strOrNull(p.symbol),
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
