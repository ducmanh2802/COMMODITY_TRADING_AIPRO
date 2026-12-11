import type { MarketCandle } from '../../src/shared/types/market.ts';

export interface SignalProvenance {
  /** ISO time of the last candle used (candle open time). Null when no candles. */
  asOf: string | null;
  /** ISO time the signals were computed. */
  computedAt: string;
  /** Provider/dataset id of the candles used (last candle source). Null when no candles. */
  source: string | null;
  timeframe: string;
  barCount: number;
}

/** Provenance of the candles feeding the signal engine. Never fabricates: empty input gives null asOf/source. */
export function buildSignalProvenance(
  candles: readonly MarketCandle[],
  timeframe: string,
  now: Date = new Date()
): SignalProvenance {
  const last = candles.length > 0 ? candles[candles.length - 1] : null;
  return {
    asOf: last?.timestamp ?? null,
    computedAt: now.toISOString(),
    source: last?.source ?? null,
    timeframe,
    barCount: candles.length,
  };
}
