import type { CandleDatasetSummary } from '../../contexts/TerminalContext';
import type { Timeframe } from '../types/instrument';
import type { MarketQuote } from '../types/market';

export type CommodityDataCoverageStatus = 'CANDLES_READY' | 'BENCHMARK_ONLY' | 'NO_DATA';

export interface CommodityDataCoverage {
  symbol: string;
  hasCandles: boolean;
  hasD1Candles: boolean;
  isBenchmarkOnly: boolean;
  hasQuotePrice: boolean;
  barCountD1: number;
  timeframes: Timeframe[];
  status: CommodityDataCoverageStatus;
}

const DEFAULT_FALLBACK_ORDER = ['KC', 'ZC', 'CL', 'GC', 'ZS', 'HG', 'NG', 'SI'] as const;

export function normalizeSymbolRoot(symbol: string): string {
  const trimmed = symbol.trim().toUpperCase();
  if (!trimmed) return '';
  const idx = trimmed.lastIndexOf(':');
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

export function hasCandlesForSymbol(
  datasets: readonly CandleDatasetSummary[],
  symbol: string,
  timeframe?: Timeframe
): boolean {
  const target = normalizeSymbolRoot(symbol);
  if (!target) return false;
  return datasets.some((ds) => {
    if (normalizeSymbolRoot(ds.symbol) !== target) return false;
    if (ds.barCount <= 0) return false;
    return timeframe ? ds.timeframe === timeframe : true;
  });
}

export function getAvailableTimeframes(
  datasets: readonly CandleDatasetSummary[],
  symbol: string
): Timeframe[] {
  const target = normalizeSymbolRoot(symbol);
  if (!target) return [];
  const tfs = new Set<Timeframe>();
  for (const ds of datasets) {
    if (normalizeSymbolRoot(ds.symbol) === target && ds.barCount > 0) {
      tfs.add(ds.timeframe);
    }
  }
  return Array.from(tfs);
}

export function pickFallbackReadySymbols(
  datasets: readonly CandleDatasetSummary[],
  timeframe?: Timeframe,
  preferredOrder: readonly string[] = DEFAULT_FALLBACK_ORDER,
  limit = 4
): string[] {
  const ready = new Set<string>();
  for (const ds of datasets) {
    if (ds.barCount <= 0) continue;
    if (timeframe && ds.timeframe !== timeframe) continue;
    const root = normalizeSymbolRoot(ds.symbol);
    if (root) ready.add(root);
  }

  const picked: string[] = [];
  for (const sym of preferredOrder) {
    if (ready.has(sym) && !picked.includes(sym)) {
      picked.push(sym);
      if (picked.length >= limit) return picked;
    }
  }
  for (const sym of Array.from(ready).sort()) {
    if (!picked.includes(sym)) {
      picked.push(sym);
      if (picked.length >= limit) return picked;
    }
  }
  return picked;
}

export function classifyCommodityDataCoverage(
  datasets: readonly CandleDatasetSummary[],
  quotesBySymbol: Readonly<Record<string, MarketQuote | undefined>>,
  symbol: string
): CommodityDataCoverage {
  const root = normalizeSymbolRoot(symbol);
  const matching = datasets.filter(
    (ds) => normalizeSymbolRoot(ds.symbol) === root && ds.barCount > 0
  );
  const d1 = matching.find((ds) => ds.timeframe === 'D1');
  const quote = quotesBySymbol[root] ?? quotesBySymbol[symbol];
  const hasQuotePrice = Boolean(quote && quote.price !== null && Number.isFinite(quote.price));
  const isBenchmarkOnly = matching.length === 0 && quote?.kind === 'BENCHMARK' && hasQuotePrice;
  const hasCandles = matching.length > 0;

  const status: CommodityDataCoverageStatus = hasCandles
    ? 'CANDLES_READY'
    : isBenchmarkOnly
      ? 'BENCHMARK_ONLY'
      : 'NO_DATA';

  return {
    symbol: root,
    hasCandles,
    hasD1Candles: Boolean(d1 && d1.barCount > 0),
    isBenchmarkOnly,
    hasQuotePrice,
    barCountD1: d1?.barCount ?? 0,
    timeframes: getAvailableTimeframes(datasets, root),
    status,
  };
}
