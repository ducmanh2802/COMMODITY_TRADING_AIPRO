/**
 * Probable roll-gap detection for UNADJUSTED continuous front-month series (e.g. Yahoo "=F").
 *
 * Such a series jumps from the expiring contract to the next one on the vendor's roll day, so the
 * close-to-close move that day contains the calendar spread, not a price change anyone earned. With only
 * the continuous series we cannot measure that spread exactly. This module estimates it:
 *
 * 1. Around every exchange-calendar expiry (roll date list passed in), look at a +-window of bars and take
 *    the largest absolute daily log return as the candidate roll day.
 * 2. Keep the candidate only if it is an outlier (|r| > zThreshold x robust sigma, sigma = MAD/0.6745).
 * 3. Apply the removal only when outliers are clearly concentrated in the expiry windows for this series
 *    (concentration = share of outliers inside windows / share of days inside windows >= minConcentration).
 *    If outliers are spread evenly (e.g. a market with tiny calendar spreads), nothing is removed, because
 *    the "gaps" would mostly be real news.
 *
 * Removing a gap = ratio back-adjustment: every bar before the gap is scaled so the gap-day return is 0.
 * This also removes any real move that happened on that day, so results are an ESTIMATE and the UI must
 * say so. Pure functions, no I/O.
 */
import type { MarketCandle } from '../../src/shared/types/market.ts';
import type { TrendLiveRollGap, TrendRollCheck, TrendRollGap } from '../../src/shared/types/analysis.ts';

export type RollGap = TrendRollGap;
/** windowShare: share of daily returns inside an expiry window (0-1). concentration: (outliersInWindows /
 *  outliers) / windowShare, null without outliers. applied: gaps removed (concentration >= minConcentration). */
export type RollGapReport = Omit<TrendRollCheck, 'adjustedBaseRates' | 'adjustedLabel'>;

export interface RollGapOptions {
  windowBars?: number;
  zThreshold?: number;
  minConcentration?: number;
}

const dayOf = (ts: string) => ts.slice(0, 10);
/** A roll date up to this many calendar days after the last bar still opens a detection window. */
export const UPCOMING_ROLL_DAYS = 10;
/** Quote vs last close beyond this many percent, near a roll date, counts as a live roll gap. */
export const LIVE_ROLL_GAP_PCT = 1.5;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Detects probable roll gaps. `rollDates` are ISO dates (YYYY-MM-DD) of contract expiries/rolls. */
export function detectRollGaps(candles: MarketCandle[], rollDates: string[], opts: RollGapOptions = {}): RollGapReport {
  const windowBars = opts.windowBars ?? 4;
  const zThreshold = opts.zThreshold ?? 3;
  const minConcentration = opts.minConcentration ?? 1.4;
  const base: RollGapReport = {
    method: 'EXPIRY_WINDOW_OUTLIER',
    windowBars,
    zThreshold,
    rollsInRange: 0,
    outliers: 0,
    outliersInWindows: 0,
    windowShare: 0,
    concentration: null,
    applied: false,
    gaps: [],
  };
  if (candles.length < 30 || rollDates.length === 0) return base;

  // rets[j] = log return from bar j to bar j+1 (attributed to bar j+1).
  const rets: number[] = [];
  for (let j = 0; j + 1 < candles.length; j++) {
    const a = candles[j].close;
    const b = candles[j + 1].close;
    rets.push(a > 0 && b > 0 ? Math.log(b / a) : 0);
  }
  const absSorted = rets.map(Math.abs).sort((x, y) => x - y);
  const sigma = absSorted[Math.floor(absSorted.length / 2)] / 0.6745;
  if (!(sigma > 0)) return base;

  const days = candles.map((c) => dayOf(c.timestamp));
  const rollIdx: number[] = [];
  let p = 0;
  for (const d of [...rollDates].sort()) {
    while (p < days.length && days[p] < d) p++;
    if (p >= days.length) {
      // Roll date after the last bar: only the next roll matters, when it is imminent (the vendor often rolls
      // a few days before the exchange expiry, so the gap bar can already be the last bar).
      if (daysBetween(days[days.length - 1], d) <= UPCOMING_ROLL_DAYS && rollIdx[rollIdx.length - 1] !== days.length) {
        rollIdx.push(days.length);
      }
      break;
    }
    if (p > 0 && rollIdx[rollIdx.length - 1] !== p) rollIdx.push(p);
  }

  const inWindow = new Set<number>();
  const candidates: number[] = [];
  for (const i of rollIdx) {
    let best = -1;
    let bestAbs = 0;
    for (let k = i - windowBars; k <= i + windowBars; k++) {
      const j = k - 1;
      if (j < 0 || j >= rets.length) continue;
      inWindow.add(j);
      const a = Math.abs(rets[j]);
      if (a > bestAbs) {
        bestAbs = a;
        best = j;
      }
    }
    if (best >= 0 && bestAbs > zThreshold * sigma) candidates.push(best);
  }

  const outlierIdx = rets.map((r, j) => (Math.abs(r) > zThreshold * sigma ? j : -1)).filter((j) => j >= 0);
  const outliersInWindows = outlierIdx.filter((j) => inWindow.has(j)).length;
  const windowShare = inWindow.size / rets.length;
  const concentration =
    outlierIdx.length > 0 && windowShare > 0 ? outliersInWindows / outlierIdx.length / windowShare : null;
  const applied = concentration !== null && concentration >= minConcentration && candidates.length > 0;
  const unique = [...new Set(candidates)].sort((x, y) => x - y);

  return {
    ...base,
    rollsInRange: rollIdx.length,
    outliers: outlierIdx.length,
    outliersInWindows,
    windowShare,
    concentration,
    applied,
    gaps: applied
      ? unique.map((j) => ({ timestamp: candles[j + 1].timestamp, returnPct: (Math.exp(rets[j]) - 1) * 100 }))
      : [],
  };
}

/** Ratio back-adjustment that zeroes each gap-day return. Returns a new array; input is not mutated. */
export function removeRollGaps(candles: MarketCandle[], gaps: RollGap[]): MarketCandle[] {
  if (gaps.length === 0) return candles;
  const gapTs = new Set(gaps.map((g) => g.timestamp));
  const factors = new Array<number>(candles.length).fill(1);
  let f = 1;
  for (let i = candles.length - 1; i >= 0; i--) {
    factors[i] = f;
    if (gapTs.has(candles[i].timestamp) && i > 0) {
      const prev = candles[i - 1].close;
      if (prev > 0) f *= candles[i].close / prev;
    }
  }
  return candles.map((c, i) =>
    factors[i] === 1
      ? c
      : { ...c, open: c.open * factors[i], high: c.high * factors[i], low: c.low * factors[i], close: c.close * factors[i] }
  );
}

/**
 * Live roll gap: the latest quote differs from the last D1 close by more than LIVE_ROLL_GAP_PCT while a roll date
 * lies within +-UPCOMING_ROLL_DAYS of the last bar / the quote day. Returns null otherwise. Pure.
 */
export function detectLiveRollGap(
  lastClose: number,
  lastBarTs: string,
  quotePrice: number | null | undefined,
  quoteTs: string | null | undefined,
  rollDates: string[] | undefined
): TrendLiveRollGap | null {
  if (!rollDates || rollDates.length === 0 || !quotePrice || !(quotePrice > 0) || !(lastClose > 0)) return null;
  const diffPct = ((quotePrice - lastClose) / lastClose) * 100;
  if (Math.abs(diffPct) < LIVE_ROLL_GAP_PCT) return null;
  const barDay = dayOf(lastBarTs);
  const quoteDay = quoteTs ? dayOf(quoteTs) : barDay;
  let best: string | null = null;
  let bestDist = Infinity;
  for (const r of rollDates) {
    const dist = Math.min(Math.abs(daysBetween(barDay, r)), Math.abs(daysBetween(quoteDay, r)));
    if (dist <= UPCOMING_ROLL_DAYS && dist < bestDist) {
      best = r;
      bestDist = dist;
    }
  }
  return best ? { quotePrice, lastClose, diffPct, rollDate: best } : null;
}
