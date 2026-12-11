import test from 'node:test';
import assert from 'node:assert/strict';
import type { MarketCandle } from '../../src/shared/types/market.ts';
import { buildSignalProvenance } from './signalProvenance.ts';

function candle(ts: string, source: string): MarketCandle {
  return {
    symbol: 'GC', exchange: 'COMEX', timeframe: 'H4', timestamp: ts, retrievedAt: ts,
    open: 1, high: 2, low: 0.5, close: 1.5, volume: 10, openInterest: null,
    isComplete: true, source, status: 'CURRENT',
  };
}

test('provenance carries last candle time, source, timeframe', () => {
  const now = new Date('2026-01-02T00:00:00.000Z');
  const p = buildSignalProvenance(
    [candle('2026-01-01T08:00:00.000Z', 'CSV'), candle('2026-01-01T12:00:00.000Z', 'VENDOR_YAHOO')],
    'H4',
    now
  );
  assert.equal(p.asOf, '2026-01-01T12:00:00.000Z');
  assert.equal(p.source, 'VENDOR_YAHOO');
  assert.equal(p.timeframe, 'H4');
  assert.equal(p.barCount, 2);
  assert.equal(p.computedAt, now.toISOString());
});

test('provenance is null (not fabricated) with no candles', () => {
  const p = buildSignalProvenance([], 'D1');
  assert.equal(p.asOf, null);
  assert.equal(p.source, null);
  assert.equal(p.barCount, 0);
});
