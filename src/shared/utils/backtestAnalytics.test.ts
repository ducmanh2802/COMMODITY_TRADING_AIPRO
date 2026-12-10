import test from 'node:test';
import assert from 'node:assert/strict';
import type { MarketCandle } from '../types/market.ts';
import { buildBacktestComparisonSeries, formatCurrencyAmount } from './backtestAnalytics.ts';

function candle(date: string, close: number): MarketCandle {
  return {
    symbol: 'KC',
    exchange: 'ICE',
    timeframe: 'D1',
    timestamp: `${date}T00:00:00.000Z`,
    retrievedAt: `${date}T00:00:00.000Z`,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 1000,
    openInterest: null,
    isComplete: true,
    source: 'Test',
    status: 'HISTORICAL',
  };
}

test('buildBacktestComparisonSeries aligns equityCurve with Buy & Hold closes and computes alpha', () => {
  const res = buildBacktestComparisonSeries({
    initialEquity: 10000,
    equityCurve: [
      { timestamp: '2026-01-01T00:00:00.000Z', equity: 10000, drawdownPct: 0 },
      { timestamp: '2026-01-02T00:00:00.000Z', equity: 10500, drawdownPct: 0 },
      { timestamp: '2026-01-03T00:00:00.000Z', equity: 9975, drawdownPct: 5 },
      { timestamp: '2026-01-04T00:00:00.000Z', equity: 12000, drawdownPct: 0 },
    ],
    candles: [
      candle('2026-01-01', 100),
      candle('2026-01-02', 110),
      candle('2026-01-03', 105),
      candle('2026-01-04', 110),
    ],
  });

  assert.equal(res.hasBuyHold, true);
  assert.equal(res.strategyReturnPct, 20);
  assert.equal(res.buyHoldReturnPct, 10);
  assert.equal(res.alphaPct, 10);
  assert.deepEqual(
    res.points.map((p) => p.buyHoldEquity),
    [10000, 11000, 10500, 11000]
  );
  assert.deepEqual(
    res.points.map((p) => p.drawdownPct),
    [0, 0, -5, 0]
  );
});

test('buildBacktestComparisonSeries returns null Buy & Hold when candles are missing', () => {
  const res = buildBacktestComparisonSeries({
    initialEquity: 10000,
    equityCurve: [
      { timestamp: '2026-01-01T00:00:00.000Z', equity: 10000, drawdownPct: 0 },
      { timestamp: '2026-01-02T00:00:00.000Z', equity: 10200, drawdownPct: 0 },
    ],
  });
  assert.equal(res.hasBuyHold, false);
  assert.equal(res.buyHoldReturnPct, null);
  assert.equal(res.alphaPct, null);
  assert.equal(res.points[0].buyHoldEquity, null);
});

test('formatCurrencyAmount handles USD, EUR, JPY, VND cleanly', () => {
  assert.equal(formatCurrencyAmount(1250.5, 'USD'), '$1,250.50');
  assert.equal(formatCurrencyAmount(-400, 'EUR'), '-€400.00');
  assert.equal(formatCurrencyAmount(50000, 'JPY'), '¥50,000');
  assert.equal(formatCurrencyAmount(2500000, 'VND'), '2,500,000 ₫');
});
