import test from 'node:test';
import assert from 'node:assert/strict';
import type { MarketCandle } from '../../src/shared/types/market.ts';
import {
  analyzeTrendOutlook,
  baseRates,
  bucketSeries,
  expectedRange,
  keyLevels,
  trendVote,
} from './trendOutlook.ts';

function makeSeries(closes: number[], incompleteLast = false): MarketCandle[] {
  const startMs = Date.parse('2024-01-01T00:00:00Z');
  return closes.map((close, idx) => {
    const open = idx === 0 ? close - 0.5 : closes[idx - 1];
    return {
      symbol: 'GC',
      exchange: 'COMEX',
      timeframe: 'D1',
      timestamp: new Date(startMs + idx * 86_400_000).toISOString(),
      retrievedAt: '2026-11-17T00:00:00Z',
      open,
      high: Math.max(open, close) + 1.2,
      low: Math.min(open, close) - 1.0,
      close,
      volume: 1000,
      openInterest: 50000,
      isComplete: !(incompleteLast && idx === closes.length - 1),
      source: 'CSV_HISTORICAL',
      status: 'HISTORICAL',
    };
  });
}

const wave = (i: number) => Math.sin(i * 0.9) * 2;
const up = (n: number) => Array.from({ length: n }, (_, i) => 100 + i * 1.5 + wave(i));
const down = (n: number) => Array.from({ length: n }, (_, i) => 600 - i * 1.5 + wave(i));
const flat = (n: number) => Array.from({ length: n }, (_, i) => 100 + Math.sin(i * 0.7) * 2);

test('uptrend votes UP with strong score', () => {
  const v = trendVote(makeSeries(up(300)));
  assert.equal(v.label, 'UP');
  assert.ok(v.score >= 4, `score ${v.score}`);
  assert.equal(v.strength, 'strong');
  assert.equal(v.rules.length, 7);
  assert.equal(v.rules.find((r) => r.id === 'TSMOM_12M')?.direction, 'up');
});

test('downtrend votes DOWN', () => {
  const v = trendVote(makeSeries(down(300)));
  assert.equal(v.label, 'DOWN');
  assert.ok(v.score <= -4);
});

test('flat (range-bound) series scores weaker than a trending one', () => {
  const meanAbs = (closes: number[]) => {
    const c = makeSeries(closes);
    let sum = 0;
    let n = 0;
    for (let t = 210; t < c.length; t++) {
      sum += Math.abs(trendVote(c, t).score);
      n++;
    }
    return sum / n;
  };
  const flatAbs = meanAbs(flat(400));
  const upAbs = meanAbs(up(400));
  assert.ok(flatAbs < upAbs - 1, `flat ${flatAbs} vs up ${upAbs}`);
  assert.ok(trendVote(makeSeries(flat(300))).rules.find((r) => r.id === 'ADX_DI')?.direction === 'flat');
});

test('short series gives na rules without throwing', () => {
  const v = trendVote(makeSeries(up(25)));
  const byId = Object.fromEntries(v.rules.map((r) => [r.id, r.direction]));
  assert.equal(byId.PRICE_VS_EMA200, 'na');
  assert.equal(byId.TSMOM_12M, 'na');
  assert.equal(byId.MACD_SIGNAL, 'na');
  assert.equal(v.availableRules, v.ups + v.downs + v.flats);
  const out = analyzeTrendOutlook(makeSeries(up(10)), 'GC', 'COMEX', 'D1');
  assert.equal(out.vote, null);
  assert.equal(out.status, 'INVALID');
  const mid = analyzeTrendOutlook(makeSeries(up(40)), 'GC', 'COMEX', 'D1');
  assert.ok(mid.vote);
  assert.equal(mid.vote.rules.find((r) => r.id === 'PRICE_VS_EMA200')?.direction, 'na');
});

test('no look-ahead: appending future bars never changes earlier bucket assignments', () => {
  const closes = [...up(150), ...down(120), ...flat(80)];
  const full = bucketSeries(makeSeries(closes));
  for (const cut of [120, 200, 280]) {
    const partial = bucketSeries(makeSeries(closes.slice(0, cut)));
    assert.deepEqual(partial, full.slice(0, cut), `cut ${cut}`);
  }
  const votePartial = trendVote(makeSeries(closes.slice(0, 200)), 199);
  const voteFull = trendVote(makeSeries(closes), 199);
  assert.deepEqual(votePartial, voteFull);
});

test('base rates: forward windows only, lowSample flag, unconditional baseline', () => {
  const candles = makeSeries(up(300));
  const r = baseRates(candles, 'UP');
  assert.ok(r.conditional.h5.n > 0);
  assert.ok(r.unconditional.h20.n >= r.conditional.h20.n);
  // in a steady uptrend history, all forward returns are positive
  assert.equal(r.conditional.h5.pctUp, 100);
  assert.ok((r.conditional.h20.p10Pct ?? 0) > 0);
  assert.equal(r.conditional.h5.lowSample, r.conditional.h5.n < 30);
  const small = baseRates(makeSeries(up(70)), 'UP');
  assert.equal(small.conditional.h20.lowSample, true);
  const none = baseRates(candles, 'DOWN');
  assert.equal(none.conditional.h5.n, 0);
  assert.equal(none.conditional.h5.lowSample, true);
  assert.equal(none.conditional.h5.medianPct, null);
  // last 20 bars never contribute to the h20 sample
  assert.ok(r.unconditional.h20.n <= 300 - 20);
});

test('expected range is symmetric and widens with sqrt time', () => {
  const candles = makeSeries(flat(100));
  const e = expectedRange(candles)!;
  assert.ok(e.atrBands && e.realizedBands);
  const [b5, b20] = e.atrBands!;
  assert.ok(Math.abs(e.center - b5.sigma1Low - (b5.sigma1High - e.center)) < 1e-9);
  assert.ok(Math.abs((b20.sigma1High - e.center) / (b5.sigma1High - e.center) - 2) < 1e-9);
  assert.ok(Math.abs(b5.sigma2High - e.center - 2 * (b5.sigma1High - e.center)) < 1e-9);
  assert.equal(expectedRange(makeSeries([100])), null);
});

test('key levels: swings and pivots from last bar', () => {
  const candles = makeSeries(flat(100));
  const k = keyLevels(candles);
  assert.ok(k.lastSwingHigh && k.lastSwingLow);
  const last = candles[candles.length - 1];
  assert.equal(k.pivots?.pivot, (last.high + last.low + last.close) / 3);
});

test('incomplete trailing candle is excluded', () => {
  const closes = up(100);
  const a = analyzeTrendOutlook(makeSeries(closes, true), 'GC', 'COMEX', 'D1');
  const b = analyzeTrendOutlook(makeSeries(closes.slice(0, 99)), 'GC', 'COMEX', 'D1');
  assert.equal(a.hasIncompleteTrailingCandle, true);
  assert.equal(a.completeCandleCount, 99);
  assert.equal(a.lastClose, b.lastClose);
  assert.deepEqual(a.vote, b.vote);
});

test('analyzeTrendOutlook: stable reasonCode alongside English reason', () => {
  const none = analyzeTrendOutlook([], 'GC', 'COMEX', 'D1');
  assert.equal(none.reasonCode, 'NO_CANDLES');
  assert.match(none.reason ?? '', /No candles provided/);
  const few = analyzeTrendOutlook(makeSeries([1, 2, 3, 4, 5].map((n) => 100 + n)), 'GC', 'COMEX', 'D1');
  assert.equal(few.reasonCode, 'TOO_FEW_BARS');
  assert.match(few.reason ?? '', /Not enough closed candles/);
});
