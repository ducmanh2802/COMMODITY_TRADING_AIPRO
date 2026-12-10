/**
 * Trend outlook (education only): 7-rule trend vote, historical base rates for the same vote bucket,
 * direction-neutral expected range and key levels. Pure functions over closed candles.
 *
 * No look-ahead: every indicator used (EMA, MACD, ATR, ADX, Donchian, TSMOM) is causal, i.e. the value at
 * bar t depends only on bars <= t, so indicators are computed once on the full series and the vote at bar t
 * uses only index t (and t-5 for the slope). The no-look-ahead test pins this down.
 */
import type { Timeframe } from '../../src/shared/types/instrument.ts';
import type { MarketCandle } from '../../src/shared/types/market.ts';
import type {
  BaseRateSet,
  ForwardStats,
  RangeBand,
  TrendBaseRates,
  TrendExpectedRange,
  TrendKeyLevels,
  TrendLabel,
  TrendOutlook,
  TrendRuleResult,
  TrendStrength,
  TrendVote,
} from '../../src/shared/types/analysis.ts';
import type { TrendReasonCode } from '../../src/shared/utils/trendReason.ts';
import { validateCandleSeries } from '../../src/shared/utils/validation.ts';
import {
  calculateADX,
  calculateATR,
  calculateEMA,
  calculateMACD,
  calculatePivotPoints,
  detectMarketStructure,
} from './technicalEngine.ts';
import { donchianSignal, tsmomSignal } from './trendRules.ts';
import { detectRollGaps, removeRollGaps } from './rollGaps.ts';

export const MIN_OUTLOOK_BARS = 30;
/** A bar needs at least this many available rules to be bucketed (keeps buckets comparable). */
export const MIN_RULES_FOR_BUCKET = 4;
export const LOW_SAMPLE_N = 30;
export const HORIZONS = [5, 20] as const;

/** Approximate bars in 12 months per timeframe. */
export function tsmomLookbackFor(timeframe: Timeframe | string): number {
  switch (timeframe) {
    case 'W1':
      return 52;
    case 'D1':
      return 252;
    case 'H4':
      return 252 * 6;
    case 'H1':
      return 252 * 23;
    default:
      return 252 * 23 * 4;
  }
}

interface Indicators {
  closes: number[];
  highs: number[];
  lows: number[];
  ema20: Array<number | null>;
  ema50: Array<number | null>;
  ema200: Array<number | null>;
  atr: Array<number | null>;
  adx: Array<number | null>;
  plusDI: Array<number | null>;
  minusDI: Array<number | null>;
  macd: Array<number | null>;
  signal: Array<number | null>;
  tsmomLookback: number;
}

function computeIndicators(candles: MarketCandle[], tsmomLookback: number): Indicators {
  const closes = candles.map((c) => c.close);
  const { adx, plusDI, minusDI } = calculateADX(candles, 14);
  const { macd, signal } = calculateMACD(closes);
  return {
    closes,
    highs: candles.map((c) => c.high),
    lows: candles.map((c) => c.low),
    ema20: calculateEMA(closes, 20),
    ema50: calculateEMA(closes, 50),
    ema200: calculateEMA(closes, 200),
    atr: calculateATR(candles, 14),
    adx,
    plusDI,
    minusDI,
    macd,
    signal,
    tsmomLookback,
  };
}

const na = (id: TrendRuleResult['id']): TrendRuleResult => ({ id, direction: 'na', value: null });

function priceVsEma(id: 'PRICE_VS_EMA50' | 'PRICE_VS_EMA200', close: number, ema: number | null): TrendRuleResult {
  if (ema === null || ema <= 0) return na(id);
  const ratio = close / ema - 1;
  return { id, direction: ratio > 0 ? 'up' : ratio < 0 ? 'down' : 'flat', value: ratio };
}

/** Vote rules at bar t, reading only bars <= t. */
function rulesAt(ind: Indicators, t: number): TrendRuleResult[] {
  const close = ind.closes[t];
  const rules: TrendRuleResult[] = [];
  rules.push(priceVsEma('PRICE_VS_EMA50', close, ind.ema50[t]));
  rules.push(priceVsEma('PRICE_VS_EMA200', close, ind.ema200[t]));

  // EMA20 slope over 5 bars, measured in ATR units; |slope| < 0.25 ATR counts as flat.
  const e = ind.ema20[t];
  const ePrev = t >= 5 ? ind.ema20[t - 5] : null;
  const atr = ind.atr[t];
  if (e === null || ePrev === null || atr === null || atr <= 0) {
    rules.push(na('EMA20_SLOPE'));
  } else {
    const slope = (e - ePrev) / atr;
    rules.push({ id: 'EMA20_SLOPE', direction: slope > 0.25 ? 'up' : slope < -0.25 ? 'down' : 'flat', value: slope });
  }

  const adx = ind.adx[t];
  const pdi = ind.plusDI[t];
  const mdi = ind.minusDI[t];
  if (adx === null || pdi === null || mdi === null) {
    rules.push(na('ADX_DI'));
  } else if (adx > 25) {
    rules.push({ id: 'ADX_DI', direction: pdi > mdi ? 'up' : pdi < mdi ? 'down' : 'flat', value: adx });
  } else {
    rules.push({ id: 'ADX_DI', direction: 'flat', value: adx });
  }

  const m = ind.macd[t];
  const s = ind.signal[t];
  if (m === null || s === null) {
    rules.push(na('MACD_SIGNAL'));
  } else {
    const h = m - s;
    rules.push({ id: 'MACD_SIGNAL', direction: h > 0 ? 'up' : h < 0 ? 'down' : 'flat', value: h });
  }

  // Donchian-20 position of the close inside the channel of the previous 20 bars: top/bottom third.
  const d = donchianSignal(ind.highs, ind.lows, ind.closes, t, 20, 10);
  if (d.entryHigh === null || d.entryLow === null) {
    rules.push(na('DONCHIAN_20'));
  } else {
    const width = d.entryHigh - d.entryLow;
    if (width <= 0) {
      rules.push({ id: 'DONCHIAN_20', direction: 'flat', value: 0.5 });
    } else {
      const pos = (close - d.entryLow) / width;
      rules.push({ id: 'DONCHIAN_20', direction: pos >= 2 / 3 ? 'up' : pos <= 1 / 3 ? 'down' : 'flat', value: pos });
    }
  }

  if (t < ind.tsmomLookback) {
    rules.push(na('TSMOM_12M'));
  } else {
    const side = tsmomSignal(ind.closes, t, ind.tsmomLookback);
    const past = ind.closes[t - ind.tsmomLookback];
    const ret = past > 0 ? close / past - 1 : null;
    rules.push({ id: 'TSMOM_12M', direction: side === 'LONG' ? 'up' : side === 'SHORT' ? 'down' : 'flat', value: ret });
  }
  return rules;
}

function summarizeVote(rules: TrendRuleResult[]): TrendVote {
  let ups = 0;
  let downs = 0;
  let flats = 0;
  for (const r of rules) {
    if (r.direction === 'up') ups++;
    else if (r.direction === 'down') downs++;
    else if (r.direction === 'flat') flats++;
  }
  const score = ups - downs;
  const label: TrendLabel = Math.abs(score) <= 1 ? 'SIDEWAYS' : score > 0 ? 'UP' : 'DOWN';
  const abs = Math.abs(score);
  const strength: TrendStrength = label === 'SIDEWAYS' || abs <= 2 ? 'weak' : abs === 3 ? 'moderate' : 'strong';
  return { rules, ups, downs, flats, availableRules: ups + downs + flats, score, label, strength };
}

/** Trend vote at bar t of an already-closed series. */
export function trendVote(candles: MarketCandle[], t = candles.length - 1, tsmomLookback = 252): TrendVote {
  const ind = computeIndicators(candles, tsmomLookback);
  return summarizeVote(rulesAt(ind, Math.max(0, Math.min(t, candles.length - 1))));
}

/** Vote bucket per bar (null when fewer than MIN_RULES_FOR_BUCKET rules are available). */
export function bucketSeries(candles: MarketCandle[], tsmomLookback = 252): Array<TrendLabel | null> {
  const ind = computeIndicators(candles, tsmomLookback);
  return candles.map((_, t) => {
    const v = summarizeVote(rulesAt(ind, t));
    return v.availableRules >= MIN_RULES_FOR_BUCKET ? v.label : null;
  });
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const toPct = (logRet: number) => (Math.exp(logRet) - 1) * 100;

function forwardStats(closes: number[], idx: number[], horizon: number): ForwardStats {
  const rets: number[] = [];
  for (const t of idx) {
    if (t + horizon >= closes.length) continue; // full forward window only
    const a = closes[t];
    const b = closes[t + horizon];
    if (a > 0 && b > 0) rets.push(Math.log(b / a));
  }
  const n = rets.length;
  if (n === 0) {
    return { horizon, n: 0, pctUp: null, medianPct: null, p10Pct: null, p90Pct: null, lowSample: true };
  }
  const sorted = [...rets].sort((x, y) => x - y);
  return {
    horizon,
    n,
    pctUp: (rets.filter((r) => r > 0).length / n) * 100,
    medianPct: toPct(quantile(sorted, 0.5)),
    p10Pct: toPct(quantile(sorted, 0.1)),
    p90Pct: toPct(quantile(sorted, 0.9)),
    lowSample: n < LOW_SAMPLE_N,
  };
}

function rateSet(closes: number[], idx: number[]): BaseRateSet {
  return { h5: forwardStats(closes, idx, 5), h20: forwardStats(closes, idx, 20) };
}

/** Forward-return base rates for bars whose vote bucket equals `bucket`, plus the unconditional baseline. */
export function baseRates(candles: MarketCandle[], bucket: TrendLabel, tsmomLookback = 252): TrendBaseRates {
  const buckets = bucketSeries(candles, tsmomLookback);
  const closes = candles.map((c) => c.close);
  const all: number[] = [];
  const same: number[] = [];
  buckets.forEach((b, t) => {
    if (b === null) return;
    all.push(t);
    if (b === bucket) same.push(t);
  });
  return {
    bucket,
    conditional: rateSet(closes, same),
    unconditional: rateSet(closes, all),
    overlappingWindows: true,
    inSampleOnly: true,
  };
}

/** Direction-neutral +-1 and +-2 sigma bands, sqrt-time scaling. */
export function expectedRange(candles: MarketCandle[]): TrendExpectedRange | null {
  if (candles.length < 2) return null;
  const closes = candles.map((c) => c.close);
  const center = closes[closes.length - 1];
  const atrArr = calculateATR(candles, 14);
  const atr14 = atrArr[atrArr.length - 1];
  let realizedVol20: number | null = null;
  if (closes.length >= 21) {
    const rets: number[] = [];
    for (let i = closes.length - 20; i < closes.length; i++) {
      if (closes[i] > 0 && closes[i - 1] > 0) rets.push(Math.log(closes[i] / closes[i - 1]));
    }
    if (rets.length >= 2) {
      const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
      const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
      realizedVol20 = Math.sqrt(variance);
    }
  }
  const band = (horizon: number, sigmaPerBar: number): RangeBand => {
    const s = sigmaPerBar * Math.sqrt(horizon);
    return {
      horizon,
      sigma1Low: center - s,
      sigma1High: center + s,
      sigma2Low: center - 2 * s,
      sigma2High: center + 2 * s,
    };
  };
  return {
    center,
    atr14: atr14 ?? null,
    realizedVol20,
    atrBands: atr14 !== null && atr14 !== undefined ? HORIZONS.map((h) => band(h, atr14)) : null,
    realizedBands: realizedVol20 !== null ? HORIZONS.map((h) => band(h, realizedVol20! * center)) : null,
  };
}

export function keyLevels(candles: MarketCandle[]): TrendKeyLevels {
  const structure = detectMarketStructure(candles, 3);
  const highs = structure.confirmedSwings.filter((s) => s.type === 'HIGH');
  const lows = structure.confirmedSwings.filter((s) => s.type === 'LOW');
  const lastHigh = highs[highs.length - 1];
  const lastLow = lows[lows.length - 1];
  const prev = candles[candles.length - 1];
  return {
    lastSwingHigh: lastHigh ? { price: lastHigh.price, timestamp: lastHigh.timestamp } : null,
    lastSwingLow: lastLow ? { price: lastLow.price, timestamp: lastLow.timestamp } : null,
    pivots: prev ? calculatePivotPoints(prev.high, prev.low, prev.close) : null,
  };
}

export function analyzeTrendOutlook(
  rawCandles: MarketCandle[],
  symbol: string,
  exchange: string,
  timeframe: Timeframe,
  /** Exchange expiry/roll dates (YYYY-MM-DD) for the roll-gap check; omit to skip it. D1 only. */
  rollDates?: string[]
): TrendOutlook {
  const tsmomLookbackBars = tsmomLookbackFor(timeframe);
  const empty = (
    status: TrendOutlook['status'],
    reason: string,
    reasonCode: TrendReasonCode,
    extra: Partial<TrendOutlook> = {}
  ): TrendOutlook => ({
    symbol,
    exchange,
    timeframe,
    status,
    reason,
    reasonCode,
    candleCount: 0,
    completeCandleCount: 0,
    hasIncompleteTrailingCandle: false,
    lastTimestamp: null,
    lastClose: null,
    tsmomLookbackBars,
    vote: null,
    baseRates: null,
    expectedRange: null,
    keyLevels: null,
    ...extra,
  });

  const validation = validateCandleSeries(rawCandles);
  if (!validation.valid) {
    return empty(
      validation.status,
      validation.errors.join('; ') || 'DATA_UNAVAILABLE - No valid candles.',
      rawCandles.length === 0 ? 'NO_CANDLES' : 'INVALID_CANDLES'
    );
  }
  const hasIncompleteTrailingCandle =
    validation.validCandles.length > 0 && !validation.validCandles[validation.validCandles.length - 1].isComplete;
  const closed = validation.validCandles.filter((c) => c.isComplete);
  const counts = {
    candleCount: validation.validCandles.length,
    completeCandleCount: closed.length,
    hasIncompleteTrailingCandle,
  };
  if (closed.length < MIN_OUTLOOK_BARS) {
    return empty(
      'INVALID',
      `Not enough closed candles (${closed.length} < ${MIN_OUTLOOK_BARS}) for a trend outlook.`,
      'TOO_FEW_BARS',
      counts
    );
  }

  const last = closed[closed.length - 1];
  const rawVote = trendVote(closed, closed.length - 1, tsmomLookbackBars);
  let vote = rawVote;
  let rates: TrendBaseRates | null =
    rawVote.availableRules >= MIN_RULES_FOR_BUCKET ? baseRates(closed, rawVote.label, tsmomLookbackBars) : null;
  let rollCheck: TrendOutlook['rollCheck'] = null;
  if (rollDates && rollDates.length > 0 && timeframe === 'D1') {
    const report = detectRollGaps(closed, rollDates);
    const adjusted = report.applied ? removeRollGaps(closed, report.gaps) : null;
    const adjVote = adjusted ? trendVote(adjusted, adjusted.length - 1, tsmomLookbackBars) : null;
    const adjRates =
      adjusted && adjVote && adjVote.availableRules >= MIN_RULES_FOR_BUCKET
        ? baseRates(adjusted, adjVote.label, tsmomLookbackBars)
        : null;
    // Concentration rule passed (report.applied): the headline uses the gap-removed series; raw label stays visible.
    const headlineAdjusted = adjVote !== null && adjVote.availableRules >= MIN_RULES_FOR_BUCKET;
    rollCheck = {
      ...report,
      adjustedLabel: adjVote ? adjVote.label : null,
      adjustedBaseRates: adjRates,
      headlineAdjusted,
      rawLabel: rawVote.label,
    };
    if (headlineAdjusted && adjVote) {
      vote = adjVote;
      rates = adjRates;
    }
  }
  return {
    symbol,
    exchange,
    timeframe,
    status: validation.status,
    reason: validation.warnings.length ? validation.warnings.join('; ') : undefined,
    ...counts,
    lastTimestamp: last.timestamp,
    lastClose: last.close,
    tsmomLookbackBars,
    vote,
    baseRates: rates,
    expectedRange: expectedRange(closed),
    keyLevels: keyLevels(closed),
    rollCheck,
  };
}
