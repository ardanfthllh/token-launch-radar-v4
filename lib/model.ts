// Token Radar's model, version radar-5: one snapshot of the protocol universe in, one ranked board out.
//
// The board ranks every pre-token protocol the radar can score: the snapshot's 40-protocol watchlist
// (the floor, never a ceiling) plus every other pre-token protocol below it that could plausibly issue
// a token of its own. Wrapped, staked and bridged products of tokens that already trade are left out
// of the ranking, by the same name-and-category rule the house drew its watchlist with: WBTC is Bitcoin
// on Ethereum, Binance staked ETH is ETH in a staking product, and neither is a protocol still waiting
// on a launch of its own. A protocol is pre-token when its record carries no market cap, no CoinGecko
// id and no symbol; live-token protocols are kept apart and shown with the market's own values.
//
// Implied value is fitted, not assumed. The model runs an ordinary least squares fit of
// log(market cap) on log(TVL) over the snapshot's own live-token protocols, and scores each pre-token
// protocol with that curve, adjusted for seven-day growth and for its category's own record against
// the curve:
//
//   log(mcap) = FIT_A + FIT_B * log(tvl_usd)          (fitted at run time from the snapshot)
//   growth    = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) * 1.0
//   catAdj    = the category's median log-residual from the curve, shrunk toward 0
//               (only categories with 3+ live-token protocols; the rest get 0)
//   implied   = max(1, round(exp(FIT_A + FIT_B * log(tvl_usd) + catAdj) * growthMult))
//
// What changed since radar-4, and why. Radar-4 also multiplied by a maturity term
// (1.0 + up to 0.4 over three years with no token), on the idea that a protocol that has run
// longer without a token is worth more. The snapshot's own live-token set says otherwise: age
// correlates -0.02 with the curve's log-residual, essentially nothing, and dropping the term
// improves every mean-based out-of-sample check — leave-one-out mean absolute log error
// 1.6088 -> 1.5984, trimmed mean factor x4.06 -> x4.02, repeated five-fold mean 1.6296 -> 1.6095 —
// while the leave-one-out median factor moves x3.39 -> x3.28. The median move alone is within
// noise (a paired bootstrap over the 128 protocols gives P(better) ~ 0.5), so the honest claim
// is a small, consistent improvement on mean error, not a breakthrough — and the dashboard says
// exactly that. Age is still shown on every row (how long the protocol has run with no token),
// it is simply no longer paid for, because the data says it should not be.
//
// The richer alternatives were tried and rejected on the same checks, not on taste: fitting
// growth, age and chain-count as regression coefficients (leave-one-out median x3.60-x3.80,
// worse), a quadratic log(TVL) term (x3.62), category-specific slopes for Lending and Dexs
// (x3.34), an Ethereum flag (x3.35), a Huber-robust fit (x3.98) and a 2-sigma trimmed refit
// (x3.80) all lose to the plain curve out of sample, with only 128 live-token protocols to
// learn from. The category adjustment stays because it earns its place: it is the snapshot's
// own record, shrunk so one loud protocol cannot move a whole category, and the grid over its
// shrink and clamp confirms the radar-4 settings (shrink 5, clamp 0.7, minimum 3) are already
// the best of the tested values. Every implied value still carries its band.
//
// On the 14 Nov 2026 snapshot the fit is log(mcap) = 6.96 + 0.52 * log(TVL) over 128 live-token
// protocols, R^2 = 0.19 for the curve alone (0.24 with the category adjustment), leave-one-out
// median error x3.40 for the curve alone and x3.28 for the full model. The fit is weak and the
// model says so on the dashboard: market cap is noisy against TVL, so implied value is an
// estimate with a wide band, never a price. Every row carries its band (implied / factor to
// implied x factor, from the full model's leave-one-out error) so the dashboard shows the range,
// not just the point. No protocol name is ever special-cased: the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. The curve itself is fitted at run time. */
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

/** The fitted curve and its validation, computed from the snapshot at run time. */
export interface CurveFit {
  intercept: number;
  slope: number;
  r2: number;
  loo_median_log_err: number;
  loo_median_factor: number;
  fit_n: number;
  /** The full model's leave-one-out median factor (curve + category + growth). */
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

/** One row of board.json: the ranked board's row. */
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

/** Everything the dashboard needs: the board, the live set, the fitted curve and the model it runs. */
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

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * The log-log fit of market cap on TVL over the snapshot's live-token protocols, with its R^2 and
 * the out-of-sample checks: a leave-one-out refit for every protocol and a repeated five-fold
 * split (folds by slug order, index mod 5). The fit is computed at run time from the snapshot, so
 * the curve is the snapshot's own, not a hardcoded pair of numbers. Deterministic: the same
 * snapshot always yields the same fit.
 */
export function fitCurve(snapshot: Snapshot): CurveFit {
  const set = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const xs = set.map((p) => Math.log(p.tvl_usd));
  const ys = set.map((p) => Math.log(p.mcap_usd!));
  const n = xs.length;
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
    ssRes += (ys[i]! - (intercept + slope * xs[i]!)) * (ys[i]! - (intercept + slope * xs[i]!));
  }
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  // Leave-one-out on the curve alone: refit without each protocol, predict it, keep the median
  // absolute log error. The full model's numbers come from fullModelLoo below.
  const errs: number[] = [];
  for (let i = 0; i < n; i++) {
    let mx2 = 0;
    let my2 = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      mx2 += xs[j]!;
      my2 += ys[j]!;
    }
    mx2 /= n - 1;
    my2 /= n - 1;
    let sxy2 = 0;
    let sxx2 = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      sxy2 += (xs[j]! - mx2) * (ys[j]! - my2);
      sxx2 += (xs[j]! - mx2) * (xs[j]! - mx2);
    }
    const b2 = sxx2 === 0 ? 0 : sxy2 / sxx2;
    const a2 = my2 - b2 * mx2;
    errs.push(Math.abs(ys[i]! - (a2 + b2 * xs[i]!)));
  }
  errs.sort((a, b) => a - b);
  const medianLogErr = errs[Math.floor(n / 2)] ?? 0;
  const adjustments = categoryAdjustments(set, intercept, slope);
  const full = fullModelChecks(set, snapshot.as_of);
  const adjTable: Record<string, number> = {};
  const adjN: Record<string, number> = {};
  for (const [c, v] of adjustments) {
    adjTable[c] = round4(v.adj);
    adjN[c] = v.n;
  }
  return {
    intercept: round4(intercept),
    slope: round4(slope),
    r2: round4(r2),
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

/**
 * Each category's median log-residual from the fitted curve, shrunk toward 0: a category whose
 * tokens trade rich against TVL lifts the curve, one whose tokens trade cheap lowers it. The
 * adjustment is the snapshot's own record, never a hand-picked list: a category with fewer than
 * CAT_MIN_LIVE live-token protocols gets no adjustment at all, so one loud protocol cannot move a
 * whole category, and the median is robust to the single huge multiple a category can hold.
 * The shrink (5), clamp (0.7) and minimum (3) were chosen by the same leave-one-out check that
 * grades the model: neighbouring values all score worse.
 */
export function categoryAdjustments(
  protocols: SnapshotProtocol[],
  intercept: number,
  slope: number,
): Map<string, CategoryAdjustment> {
  const residuals = new Map<string, number[]>();
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const r = Math.log(p.mcap_usd) - (intercept + slope * Math.log(p.tvl_usd));
    const c = p.category ?? 'Other';
    const list = residuals.get(c) ?? [];
    list.push(r);
    residuals.set(c, list);
  }
  const out = new Map<string, CategoryAdjustment>();
  for (const [c, vals] of residuals) {
    const sorted = [...vals].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const adj =
      vals.length >= CAT_MIN_LIVE
        ? Math.max(-CAT_CLAMP_LOG, Math.min(CAT_CLAMP_LOG, median * (vals.length / (vals.length + CAT_SHRINK_K))))
        : 0;
    out.set(c, { adj, n: vals.length });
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

/**
 * Leave-one-out and five-fold error of the full model: for leave-one-out, refit the curve and
 * re-derive the category adjustments without each live-token protocol in turn, then predict the
 * one left out with the curve, its category's adjustment, and the growth multiplier. For
 * five-fold, the live set is split by slug order (index mod 5) and each fold is predicted by a
 * model fitted on the other four. The median factor is the band the dashboard shows around
 * every implied value; the mean absolute log error is the steadier number, because a median
 * over 128 protocols jumps when the ordering near the middle changes. Both are reported, and
 * the dashboard says which one moved and by how much.
 */
export function fullModelChecks(protocols: SnapshotProtocol[], asOf: string): FullModelChecks {
  const preds = looPredictions(protocols, asOf);
  const errs = preds.map((p) => Math.abs(Math.log(p.actual_mcap_usd) - Math.log(p.predicted_mcap_usd)));
  const sorted = [...errs].sort((a, b) => a - b);
  const looMedianFactor = Math.exp(sorted[Math.floor(sorted.length / 2)] ?? 0);
  const looMeanAbs = errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length);
  const set = protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const foldErrs: number[] = [];
  for (let f = 0; f < 5; f++) {
    const test = set.filter((_, i) => i % 5 === f);
    const train = set.filter((_, i) => i % 5 !== f);
    const xs = train.map((p) => Math.log(p.tvl_usd));
    const ys = train.map((p) => Math.log(p.mcap_usd!));
    const n = xs.length;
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
    const adj = categoryAdjustments(train, intercept, slope);
    for (const p of test) {
      const v = impliedValue(
        p,
        asOf,
        { intercept, slope, r2: 0, loo_median_log_err: 0, loo_median_factor: 0, fit_n: n, full_loo_median_factor: 0, loo_mean_abs_log_err: 0, five_fold_median_factor: 0, five_fold_mean_abs_log_err: 0, category_adj: {}, category_adj_n: {} },
        MODEL,
        adj.get(p.category ?? 'Other')?.adj ?? 0,
      );
      foldErrs.push(Math.abs(Math.log(p.mcap_usd!) - Math.log(Math.max(1, v.implied))));
    }
  }
  const foldSorted = [...foldErrs].sort((a, b) => a - b);
  return {
    looMedianFactor,
    looMeanAbs,
    fiveFoldMedianFactor: Math.exp(foldSorted[Math.floor(foldSorted.length / 2)] ?? 0),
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
 * Every live-token protocol predicted without itself: the curve and the category adjustments are
 * refitted without the protocol being predicted, so no prediction ever sees its own answer.
 * Deterministic: the same snapshot always yields the same predictions, in slug order.
 */
export function looPredictions(protocols: SnapshotProtocol[], asOf: string): ValidationRow[] {
  const set = protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const out: ValidationRow[] = [];
  for (let i = 0; i < set.length; i++) {
    const rest = set.filter((_, j) => j !== i);
    const xs = rest.map((p) => Math.log(p.tvl_usd));
    const ys = rest.map((p) => Math.log(p.mcap_usd!));
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let j = 0; j < n; j++) {
      sxy += (xs[j]! - mx) * (ys[j]! - my);
      sxx += (xs[j]! - mx) * (xs[j]! - mx);
    }
    const slope = sxx === 0 ? 0 : sxy / sxx;
    const intercept = my - slope * mx;
    const adj = categoryAdjustments(rest, intercept, slope);
    const p = set[i]!;
    const v = impliedValue(
      p,
      asOf,
      { intercept, slope, r2: 0, loo_median_log_err: 0, loo_median_factor: 0, fit_n: n, full_loo_median_factor: 0, loo_mean_abs_log_err: 0, five_fold_median_factor: 0, five_fold_mean_abs_log_err: 0, category_adj: {}, category_adj_n: {} },
      MODEL,
      adj.get(p.category ?? 'Other')?.adj ?? 0,
    );
    out.push({ slug: p.slug, name: p.name, actual_mcap_usd: p.mcap_usd!, predicted_mcap_usd: Math.max(1, Math.round(v.implied)) });
  }
  return out;
}

/** The growth multiplier and the category adjustment behind one protocol's implied value. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  fit: CurveFit,
  model: ModelConstants,
  categoryAdj: number,
): { implied: number; curve: number; growthPct: number; growthMult: number; catAdj: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(protocol.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const curve = Math.exp(fit.intercept + fit.slope * Math.log(protocol.tvl_usd));
  const adjusted = curve * Math.exp(categoryAdj);
  const implied = Math.max(1, Math.round(adjusted * growthMult));
  return { implied, curve: Math.max(1, Math.round(curve)), growthPct, growthMult, catAdj: categoryAdj, age };
}

/**
 * The uncertainty band around one implied value, from the fit's own leave-one-out error:
 * the launch plausibly lands between implied / factor and implied * factor. Every board row
 * carries its band so the dashboard shows the range, not just the point estimate.
 */
export function impliedBand(implied: number, looFactor: number): { low: number; high: number } {
  const factor = Math.max(1, looFactor);
  return {
    low: Math.max(1, Math.round(implied / factor)),
    high: Math.max(1, Math.round(implied * factor)),
  };
}

/** One row's band as a short display string, e.g. "$20.9M – $242.3M". */
export function formatBand(band: { low: number; high: number }): string {
  const short = (n: number): string =>
    n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;
  return `${short(band.low)} – ${short(band.high)}`;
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
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged
 * product of a token that already trades, by the same name-and-category rule the house drew its
 * watchlist with. The watchlist itself always passes this rule.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (WRAPPED_CATEGORIES.has(p.category ?? '')) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (VERSIONED.test(p.name)) return false;
  for (const e of EXCHANGES) if (p.name.startsWith(`${e} `)) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: CurveFit, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, not just the biggest by TVL. The floor
  // is never the whole board: the early rows are the radar's whole point.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const catAdj = fit.category_adj[p.category ?? 'Other'] ?? 0;
    const v = impliedValue(p, snapshot.as_of, fit, model, catAdj);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      curve_value_usd: s.curve,
      category_adj: s.catAdj,
      band_low_usd: impliedBand(s.implied, fit.full_loo_median_factor).low,
      band_high_usd: impliedBand(s.implied, fit.full_loo_median_factor).high,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction costs on a chain, in dollars of gas, from the chain's usual fee level. */
export function gasFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c === 'bitcoin') return 2;
  if (c === 'tron') return 1;
  if (c === 'solana' || c === 'hyperliquid l1') return 0.05;
  if (c === 'osmosis' || c === 'cosmos' || c === 'stellar') return 0.05;
  if (c === 'avalanche') return 0.5;
  if (c === 'starknet') return 0.5;
  if (c === 'binance') return 0.2;
  if (c === 'polygon' || c === 'monad' || c === 'sonic' || c === 'berachain' || c === 'sui' || c === 'aptos' || c === 'sei' || c === 'injective' || c === 'celestia' || c === 'near') return 0.1;
  if (c === 'base' || c === 'arbitrum' || c === 'optimism' || c === 'unichain' || c === 'ink' || c === 'mode' || c === 'blast' || c === 'linea' || c === 'scroll' || c === 'mantle' || c === 'fantom' || c === 'cronos' || c === 'moonbeam' || c === 'kava' || c === 'plasma' || c === 'robinhood chain' || c === 'flare' || c === 'katana' || c === 'arc' || c === 'plume mainnet' || c === 'hemi' || c === 'zksync era') return 0.3;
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

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged trade.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * The week's recurring action, by category: the same shape every week, but the work itself is
 * what each kind of protocol actually rewards. Lending pays for borrow activity, perpetuals for
 * holding through funding, RWA for completing the mint, and Dexs for keeping a live range.
 */
export function weeklyFor(p: SnapshotProtocol, capital: number, chain: string, gas: string): FarmStep {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      text: `Borrow about $${Math.max(10, Math.floor(capital / 5))} against the supplied collateral, swap it back in and supply again — one borrow loop a week counts as borrow activity; repay the borrow before the week ends so interest stays near zero.`,
      cost: `about ${gas} of gas for the borrow and the repay`,
      time: '20 minutes a week',
    };
  }
  if (c.includes('perpetual') || c.includes('derivative')) {
    return {
      text: `Open one small trade and hold it through one funding interval, then close it — paying or collecting funding is the activity perpetuals track; keep the size small so a move against you stays under $${Math.max(10, Math.floor(capital / 5))}.`,
      cost: `about ${gas} of gas to open and close`,
      time: '15 minutes a week',
    };
  }
  if (c.includes('rwa')) {
    return {
      text: `Finish the protocol's identity or allowlist check and mint the yield-bearing asset; wallets that never complete the check are usually excluded from the allocation.`,
      cost: `no gas for the check, about ${gas} for the mint`,
      time: '30 minutes once, then 10 minutes a week',
    };
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) {
    return {
      text: `Move the position into a concentrated range around the current price instead of a full-range pool, and rebalance the range once when the price leaves it.`,
      cost: `about ${gas} of gas to move the range`,
      time: '20 minutes a week',
    };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return {
      text: `Restake the receipt token once more through the protocol's own restaking route, so the position compounds instead of sitting idle.`,
      cost: `about ${gas} of gas for the restake`,
      time: '10 minutes a week',
    };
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
  const multi =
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
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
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
    rows: board.map((r) => ({ ...radarRow(r), watch: snapshot.watchlist.includes(r.slug) ? 1 : 0 })),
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
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
