import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MarketCandle } from '../../src/shared/types/market.ts';
import { detectLiveRollGap, detectRollGaps, removeRollGaps } from './rollGaps.ts';
import { analyzeTrendOutlook } from './trendOutlook.ts';

const DAY = 86_400_000;
const START = Date.UTC(2020, 0, 1);

/** Deterministic small noise (+-0.5%) so the robust sigma is non-zero. */
function series(n: number, jumps: Record<number, number> = {}): MarketCandle[] {
  let price = 100;
  let seed = 7;
  const out: MarketCandle[] = [];
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647;
    const noise = ((seed / 2147483647) - 0.5) * 0.01;
    if (i > 0) price *= Math.exp(noise + (jumps[i] ?? 0));
    const ts = new Date(START + i * DAY).toISOString();
    out.push({
      symbol: 'X',
      exchange: 'TEST',
      timeframe: 'D1',
      timestamp: ts,
      retrievedAt: ts,
      open: price,
      high: price * 1.002,
      low: price * 0.998,
      close: price,
      volume: 1000,
      openInterest: null,
      source: 'TEST',
      status: 'HISTORICAL',
      isComplete: true,
    } as MarketCandle);
  }
  return out;
}

const dateAt = (i: number) => new Date(START + i * DAY).toISOString().slice(0, 10);
const ROLLS = [60, 120, 180, 240, 300, 360];

test('jumps concentrated at expiries are detected and removed', () => {
  const jumps = Object.fromEntries(ROLLS.map((i) => [i + 1, 0.06]));
  const candles = series(400, jumps);
  const rep = detectRollGaps(candles, ROLLS.map(dateAt));
  assert.equal(rep.rollsInRange, ROLLS.length);
  assert.equal(rep.applied, true);
  assert.equal(rep.gaps.length, ROLLS.length);
  assert.ok(rep.concentration !== null && rep.concentration > 1.4);
  for (const g of rep.gaps) assert.ok(g.returnPct > 5);
});

test('outliers spread away from expiries are not treated as roll gaps', () => {
  const jumps = Object.fromEntries([30, 90, 150, 210, 270, 330].map((i) => [i, 0.06]));
  const rep = detectRollGaps(series(400, jumps), ROLLS.map(dateAt));
  assert.equal(rep.applied, false);
  assert.deepEqual(rep.gaps, []);
});

test('no outliers at all -> nothing applied, concentration null', () => {
  const rep = detectRollGaps(series(400), ROLLS.map(dateAt));
  assert.equal(rep.outliers, 0);
  assert.equal(rep.concentration, null);
  assert.equal(rep.applied, false);
});

test('removeRollGaps zeroes the gap-day return, keeps the last bar and does not mutate input', () => {
  const candles = series(200, { 101: 0.08 });
  const before = candles.map((c) => c.close);
  const gapTs = candles[101].timestamp;
  const adj = removeRollGaps(candles, [{ timestamp: gapTs, returnPct: 8 }]);
  assert.deepEqual(candles.map((c) => c.close), before);
  assert.ok(Math.abs(adj[101].close / adj[100].close - 1) < 1e-12);
  assert.equal(adj[199].close, candles[199].close);
  // Returns away from the gap are unchanged.
  assert.ok(Math.abs(adj[50].close / adj[49].close - candles[50].close / candles[49].close) < 1e-12);
  // High/low scaled together with close.
  assert.ok(Math.abs(adj[10].high / adj[10].close - candles[10].high / candles[10].close) < 1e-12);
});

test('short series or no roll dates -> empty report', () => {
  assert.equal(detectRollGaps(series(20), [dateAt(10)]).applied, false);
  assert.equal(detectRollGaps(series(200), []).rollsInRange, 0);
});

test('analyzeTrendOutlook adds rollCheck only for D1 with roll dates', () => {
  const jumps = Object.fromEntries(ROLLS.map((i) => [i + 1, 0.06]));
  const candles = series(400, jumps);
  const withRolls = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1', ROLLS.map(dateAt));
  assert.ok(withRolls.rollCheck);
  assert.equal(withRolls.rollCheck.applied, true);
  assert.ok(withRolls.rollCheck.adjustedLabel !== null);
  const without = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1');
  assert.equal(without.rollCheck, null);
  const h4 = analyzeTrendOutlook(candles, 'X', 'TEST', 'H4', ROLLS.map(dateAt));
  assert.equal(h4.rollCheck, null);
});

/** Downtrend with +4% roll jumps at ROLLS and a fresh gap on the newest bar (roll date 2 days after the last bar). */
function downtrendWithFreshGap(jump: number) {
  const n = 420;
  const jumps: Record<number, number> = Object.fromEntries(ROLLS.map((i) => [i + 1, 0.04]));
  jumps[n - 1] = jump;
  const rolls = [...ROLLS.map(dateAt), dateAt(n + 2)];
  return { candles: downSeries(n, jumps), rolls, n };
}
function downSeries(n: number, jumps: Record<number, number>): MarketCandle[] {
  const base = series(n, {});
  let price = 100;
  return base.map((c, i) => {
    const noise = Math.log(c.close / (i > 0 ? base[i - 1].close : c.close));
    if (i > 0) price *= Math.exp(noise - 0.002 + (jumps[i] ?? 0));
    return { ...c, open: price, high: price * 1.002, low: price * 0.998, close: price };
  });
}

test('headline vote uses the roll-adjusted series; raw label kept in rollCheck', () => {
  const { candles, rolls } = downtrendWithFreshGap(0.09);
  const raw = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1');
  const o = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1', rolls);
  assert.equal(o.rollCheck?.applied, true);
  assert.equal(o.rollCheck?.headlineAdjusted, true);
  assert.equal(o.vote?.label, 'DOWN');
  assert.notEqual(raw.vote?.label, o.vote?.label);
  assert.equal(o.rollCheck?.rawLabel, raw.vote?.label);
  assert.equal(o.rollCheck?.adjustedLabel, o.vote?.label);
  assert.equal(o.baseRates?.bucket, 'DOWN');
});

test('no gap: headline vote unchanged by roll dates', () => {
  const candles = downSeries(420, {});
  const raw = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1');
  const o = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1', [...ROLLS.map(dateAt)]);
  assert.equal(o.rollCheck?.headlineAdjusted, false);
  assert.equal(o.vote?.label, raw.vote?.label);
  assert.equal(o.vote?.score, raw.vote?.score);
});

test('upcoming roll date after the last bar opens a detection window', () => {
  const { candles, rolls } = downtrendWithFreshGap(0.09);
  const rep = detectRollGaps(candles, rolls);
  assert.ok(rep.gaps.some((g) => g.timestamp === candles[candles.length - 1].timestamp));
  // a roll date far in the future does not
  const far = detectRollGaps(candles, [...ROLLS.map(dateAt), dateAt(candles.length + 60)]);
  assert.ok(!far.gaps.some((g) => g.timestamp === candles[candles.length - 1].timestamp));
});

test('trend alert: roll gap on the newest bar flips the raw label but not the adjusted one (no false alert)', async () => {
  const { detectTrendChange } = await import('../services/notify/trendAlerts.ts');
  const prevC = downSeries(419, Object.fromEntries(ROLLS.map((i) => [i + 1, 0.04])));
  const { candles, rolls } = downtrendWithFreshGap(0.12);
  const prevOut = analyzeTrendOutlook(prevC, 'X', 'TEST', 'D1', rolls);
  const nowRaw = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1');
  const nowAdj = analyzeTrendOutlook(candles, 'X', 'TEST', 'D1', rolls);
  const obs = (o: typeof nowAdj) => ({ label: o.vote!.label, barTs: o.lastTimestamp!, score: o.vote!.score, available: o.vote!.availableRules });
  const prev = { label: prevOut.vote!.label, barTs: prevOut.lastTimestamp!, alertDay: null };
  assert.equal(detectTrendChange(prev, obs(nowRaw), '2030-01-01').alert, nowRaw.vote!.label !== prev.label);
  assert.equal(detectTrendChange(prev, obs(nowAdj), '2030-01-01').alert, false);
});

test('live roll gap: big quote jump near a roll date is flagged, otherwise null', () => {
  const g = detectLiveRollGap(539.5, '2026-12-09T00:00:00.000Z', 571.75, '2026-12-10T11:00:00.000Z', ['2026-12-14']);
  assert.ok(g && g.rollDate === '2026-12-14' && Math.abs(g.diffPct - 5.98) < 0.05);
  assert.equal(detectLiveRollGap(539.5, '2026-12-09T00:00:00.000Z', 571.75, null, ['2027-03-12']), null);
  assert.equal(detectLiveRollGap(539.5, '2026-12-09T00:00:00.000Z', 541, null, ['2026-12-14']), null);
  assert.equal(detectLiveRollGap(539.5, '2026-12-09T00:00:00.000Z', null, null, ['2026-12-14']), null);
  assert.equal(detectLiveRollGap(539.5, '2026-12-09T00:00:00.000Z', 571.75, null, undefined), null);
});
