import test from 'node:test';
import assert from 'node:assert/strict';
import type { TrendBoardRow } from '../../../shared/types/analysis';
import { summarizeTrend } from './trendCardMath';

function row(symbol: string, label: 'UP' | 'DOWN' | 'SIDEWAYS' | null, score = 0): TrendBoardRow {
  return {
    symbol, exchange: 'X', name: symbol, timeframe: 'D1', hasData: label !== null, reason: null, status: 'HISTORICAL', sourceQuality: null,
    source: 's', rollUnadjusted: false, completeCandleCount: 10, lastClose: 1, lastTimestamp: null,
    vote: label ? { rules: [], ups: 0, downs: 0, flats: 0, availableRules: 7, score, label, strength: 'moderate' } : null,
    baseRates: null, edgeH5: null, edgeH20: null, band20: null, swingHigh: null, swingLow: null,
  };
}

test('counts per label ignore rows without data', () => {
  const s = summarizeTrend([row('A', 'UP', 4), row('B', 'DOWN', -2), row('C', 'SIDEWAYS', 0), row('D', 'UP', 1), row('E', null)]);
  assert.deepEqual(s.counts, { up: 2, down: 1, sideways: 1, total: 4 });
});

test('top-N picks by absolute score, ties by symbol', () => {
  const s = summarizeTrend([row('A', 'UP', 2), row('B', 'DOWN', -5), row('C', 'UP', 5), row('D', 'SIDEWAYS', 0), row('E', 'UP', -2)]);
  assert.deepEqual(s.top.map((r) => r.symbol), ['B', 'C', 'A']);
  assert.equal(summarizeTrend([row('A', 'UP', 1)], [], 3).top.length, 1);
  assert.equal(summarizeTrend([], []).top.length, 0);
});

test('watch rows keep watchlist order, skip missing/no-data and duplicates', () => {
  const rows = [row('A', 'UP', 1), row('B', 'DOWN', -1), row('C', null)];
  const s = summarizeTrend(rows, ['B', 'Z', 'C', 'A', 'B']);
  assert.deepEqual(s.watch.map((r) => r.symbol), ['B', 'A']);
});
