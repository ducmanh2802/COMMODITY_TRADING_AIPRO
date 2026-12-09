import type { ForwardStats, RangeBand, TrendExpectedRange, TrendKeyLevels, TrendRuleDirection, TrendRuleId } from '../../../shared/types/analysis';
import type { LineSpec } from '../charts/CandleChart';

/** Lesson ids (real, from the curriculum) linked from the explanation blocks. */
export const TREND_LESSONS = {
  trend: 'l4-technical',
  atr: 'l6-indicators',
  overfit: 'l7-backtest',
  seasonal: 'l4-seasonal',
} as const;

export const RULE_ORDER: readonly TrendRuleId[] = [
  'PRICE_VS_EMA50',
  'PRICE_VS_EMA200',
  'EMA20_SLOPE',
  'ADX_DI',
  'MACD_SIGNAL',
  'DONCHIAN_20',
  'TSMOM_12M',
];

/** Score as a position on a -1..+1 scale (0 when no rule is available). */
export function gaugeFraction(score: number, availableRules: number): number {
  if (!Number.isFinite(score) || !(availableRules > 0)) return 0;
  return Math.max(-1, Math.min(1, score / availableRules));
}

export type GaugeTone = 'up' | 'down' | 'flat';

export function gaugeTone(score: number): GaugeTone {
  return score > 0 ? 'up' : score < 0 ? 'down' : 'flat';
}

/** Filled part of the gauge: starts at the centre (50%) and grows to the side of the score. */
export function gaugeFill(frac: number): { leftPct: number; widthPct: number } {
  const f = Math.max(-1, Math.min(1, frac));
  const widthPct = Math.abs(f) * 50;
  return { leftPct: f >= 0 ? 50 : 50 - widthPct, widthPct };
}

function signed(v: number, digits: number, suffix = ''): string {
  const s = v.toFixed(digits);
  return `${v > 0 && Number(s) !== 0 ? '+' : ''}${s}${suffix}`;
}

/** Raw value behind a vote, short and unit-aware. Null value -> null (caller shows "not enough data"). */
export function ruleValueText(id: TrendRuleId, value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  switch (id) {
    case 'PRICE_VS_EMA50':
    case 'PRICE_VS_EMA200':
    case 'TSMOM_12M':
      return signed(value * 100, 1, '%');
    case 'EMA20_SLOPE':
      return signed(value, 2, ' ATR');
    case 'ADX_DI':
      return `ADX ${value.toFixed(1)}`;
    case 'MACD_SIGNAL':
      return signed(value, 2);
    case 'DONCHIAN_20':
      return `${(value * 100).toFixed(0)}%`;
  }
}

export function directionTone(d: TrendRuleDirection): 'up' | 'down' | 'flat' | 'na' {
  return d;
}

/** One horizontal P10..P90 bar on a shared axis, as percentages of the track width. */
export interface RangeBarGeom {
  leftPct: number;
  widthPct: number;
  medianPct: number;
  zeroPct: number;
}

export function sharedAxis(stats: ForwardStats[]): { min: number; max: number } | null {
  const vals: number[] = [0];
  for (const s of stats) {
    for (const v of [s.p10Pct, s.p90Pct, s.medianPct]) if (v !== null && Number.isFinite(v)) vals.push(v);
  }
  if (vals.length <= 1) return null;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = (hi - lo || 1) * 0.08;
  return { min: lo - pad, max: hi + pad };
}

export function rangeBarGeom(s: ForwardStats, axis: { min: number; max: number } | null): RangeBarGeom | null {
  if (!axis || s.p10Pct === null || s.p90Pct === null || s.medianPct === null) return null;
  const span = axis.max - axis.min;
  if (!(span > 0)) return null;
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - axis.min) / span) * 100));
  const left = pos(Math.min(s.p10Pct, s.p90Pct));
  const right = pos(Math.max(s.p10Pct, s.p90Pct));
  return { leftPct: left, widthPct: Math.max(right - left, 0.5), medianPct: pos(s.medianPct), zeroPct: pos(0) };
}

export function pickBands(range: TrendExpectedRange | null, source: 'atr' | 'realized', horizon: number): RangeBand | null {
  const list = source === 'atr' ? range?.atrBands : range?.realizedBands;
  return list?.find((b) => b.horizon === horizon) ?? null;
}

/** Horizons offered by the range toggle (those present in the response), ascending. */
export function bandHorizons(range: TrendExpectedRange | null): number[] {
  const set = new Set<number>();
  for (const b of [...(range?.atrBands ?? []), ...(range?.realizedBands ?? [])]) set.add(b.horizon);
  return [...set].sort((a, b) => a - b);
}

export interface OverlayLabels {
  sigma1: string;
  sigma2: string;
  swingHigh: string;
  swingLow: string;
  pivot: string;
}

/**
 * Horizontal lines for the candle chart: +-1 sigma / +-2 sigma band edges, last swing high/low and the pivot.
 * Each line is flat over the last `maxBars` candles (the chart only draws over existing candles).
 */
export function buildOutlookOverlays(
  timestamps: string[],
  band: RangeBand | null,
  levels: TrendKeyLevels | null,
  labels: OverlayLabels,
  maxBars = 160,
): LineSpec[] {
  const ts = timestamps.slice(-maxBars);
  if (ts.length < 2) return [];
  const flat = (id: string, label: string, color: string, v: number | null | undefined, lineWidth: 1 | 2 | 3 = 1): LineSpec | null =>
    v === null || v === undefined || !Number.isFinite(v) ? null : { id, label, color, timestamps: ts, values: ts.map(() => v), lineWidth };
  const out = [
    flat('s1h', `${labels.sigma1} +`, 'var(--accent)', band?.sigma1High, 2),
    flat('s1l', `${labels.sigma1} -`, 'var(--accent)', band?.sigma1Low, 2),
    flat('s2h', `${labels.sigma2} +`, 'var(--muted)', band?.sigma2High),
    flat('s2l', `${labels.sigma2} -`, 'var(--muted)', band?.sigma2Low),
    flat('swh', labels.swingHigh, 'var(--negative)', levels?.lastSwingHigh?.price),
    flat('swl', labels.swingLow, 'var(--positive)', levels?.lastSwingLow?.price),
    flat('pvt', labels.pivot, 'var(--warning)', levels?.pivots?.pivot),
  ];
  return out.filter((l): l is LineSpec => l !== null);
}

/** Percent distance of a band edge from the centre, e.g. 2.4 for +2.4%. */
export function bandPct(center: number, edge: number): number | null {
  return center > 0 && Number.isFinite(edge) ? ((edge - center) / center) * 100 : null;
}
