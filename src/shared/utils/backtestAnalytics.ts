import type { MarketCandle } from '../types/market';

export interface BacktestEquityPoint {
  timestamp: string;
  equity: number;
  drawdownPct: number;
}

export interface BacktestComparisonPoint {
  index: number;
  date: string;
  timestamp: string;
  equity: number;
  drawdownPct: number;
  buyHoldEquity: number | null;
}

export interface BacktestComparisonSummary {
  points: BacktestComparisonPoint[];
  strategyReturnPct: number;
  buyHoldReturnPct: number | null;
  alphaPct: number | null;
  hasBuyHold: boolean;
}

export function buildBacktestComparisonSeries(input: {
  equityCurve: readonly BacktestEquityPoint[];
  initialEquity: number;
  candles?: readonly MarketCandle[];
}): BacktestComparisonSummary {
  const { equityCurve, initialEquity, candles = [] } = input;
  if (equityCurve.length === 0) {
    return {
      points: [],
      strategyReturnPct: 0,
      buyHoldReturnPct: null,
      alphaPct: null,
      hasBuyHold: false,
    };
  }

  const closeByTs = new Map<string, number>();
  const completeCloses: Array<{ timestamp: string; close: number }> = [];
  for (const c of candles) {
    if (c.isComplete === false || !Number.isFinite(c.close) || c.close <= 0) continue;
    closeByTs.set(c.timestamp, c.close);
    closeByTs.set(c.timestamp.slice(0, 10), c.close);
    completeCloses.push({ timestamp: c.timestamp, close: c.close });
  }

  const firstCurveTs = equityCurve[0].timestamp;
  const startPrice =
    closeByTs.get(firstCurveTs) ??
    closeByTs.get(firstCurveTs.slice(0, 10)) ??
    completeCloses[0]?.close ??
    null;

  let matchedCount = 0;
  let lastMatchedPrice = startPrice;

  const points: BacktestComparisonPoint[] = equityCurve.map((pt, idx) => {
    const matched =
      closeByTs.get(pt.timestamp) ??
      closeByTs.get(pt.timestamp.slice(0, 10)) ??
      null;
    if (matched !== null) {
      matchedCount++;
      lastMatchedPrice = matched;
    }
    const refPrice = matched ?? lastMatchedPrice;
    const buyHoldEquity =
      startPrice !== null && startPrice > 0 && refPrice !== null && Number.isFinite(initialEquity)
        ? Math.round((initialEquity * (refPrice / startPrice)) * 100) / 100
        : null;

    const rawDd = Number.isFinite(pt.drawdownPct) ? Math.abs(pt.drawdownPct) : 0;
    const dd = rawDd === 0 ? 0 : -rawDd;

    return {
      index: idx + 1,
      date: pt.timestamp.slice(0, 10),
      timestamp: pt.timestamp,
      equity: Math.round(pt.equity * 100) / 100,
      drawdownPct: Math.round(dd * 100) / 100,
      buyHoldEquity,
    };
  });

  const finalEquity = equityCurve[equityCurve.length - 1].equity;
  const safeInitial = initialEquity > 0 ? initialEquity : equityCurve[0].equity || 1;
  const strategyReturnPct = Math.round(((finalEquity - safeInitial) / safeInitial) * 10000) / 100;

  const hasBuyHold = matchedCount >= 2 && startPrice !== null;
  const lastBuyHold = hasBuyHold ? points[points.length - 1]?.buyHoldEquity ?? null : null;
  const buyHoldReturnPct =
    hasBuyHold && lastBuyHold !== null
      ? Math.round(((lastBuyHold - safeInitial) / safeInitial) * 10000) / 100
      : null;

  const alphaPct =
    buyHoldReturnPct !== null ? Math.round((strategyReturnPct - buyHoldReturnPct) * 100) / 100 : null;

  return {
    points: hasBuyHold ? points : points.map((p) => ({ ...p, buyHoldEquity: null })),
    strategyReturnPct,
    buyHoldReturnPct,
    alphaPct,
    hasBuyHold,
  };
}

export function formatCurrencyAmount(
  value: number,
  currency: string | undefined,
  digits = 2
): string {
  if (!Number.isFinite(value)) return '—';
  const cur = (currency || 'USD').toUpperCase();
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  if (cur === 'USD' || cur === 'US$' || cur === 'USD_CENTS') return `${sign}$${formatted}`;
  if (cur === 'EUR') return `${sign}€${formatted}`;
  if (cur === 'JPY') return `${sign}¥${Math.round(abs).toLocaleString('en-US')}`;
  if (cur === 'VND') return `${sign}${Math.round(abs).toLocaleString('en-US')} ₫`;
  return `${sign}${formatted} ${cur}`;
}
