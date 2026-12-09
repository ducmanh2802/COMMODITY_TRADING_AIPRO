import test from 'node:test';
import assert from 'node:assert/strict';
import type { ForwardStats, RangeBand, TrendKeyLevels } from '../../../shared/types/analysis';
import {
  bandPct,
  buildOutlookOverlays,
  gaugeFill,
  gaugeFraction,
  gaugeTone,
  pickBands,
  rangeBarGeom,
  ruleValueText,
  sharedAxis,
} from './trendOutlookHelpers';

const stats = (p10: number | null, med: number | null, p90: number | null): ForwardStats => ({
  horizon: 5, n: 50, pctUp: 60, medianPct: med, p10Pct: p10, p90Pct: p90, lowSample: false,
});

test('gaugeFraction clamps and handles zero available', () => {
  assert.equal(gaugeFraction(3, 6), 0.5);
  assert.equal(gaugeFraction(-9, 6), -1);
  assert.equal(gaugeFraction(2, 0), 0);
  assert.equal(gaugeFraction(Number.NaN, 5), 0);
});

test('gaugeFill grows from the centre toward the score side', () => {
  assert.deepEqual(gaugeFill(0.5), { leftPct: 50, widthPct: 25 });
  assert.deepEqual(gaugeFill(-1), { leftPct: 0, widthPct: 50 });
  assert.deepEqual(gaugeFill(0), { leftPct: 50, widthPct: 0 });
  assert.equal(gaugeTone(2), 'up');
  assert.equal(gaugeTone(-1), 'down');
  assert.equal(gaugeTone(0), 'flat');
});

test('ruleValueText formats per rule and returns null for n/a', () => {
  assert.equal(ruleValueText('PRICE_VS_EMA50', 0.0234), '+2.3%');
  assert.equal(ruleValueText('PRICE_VS_EMA200', -0.05), '-5.0%');
  assert.equal(ruleValueText('EMA20_SLOPE', 0.421), '+0.42 ATR');
  assert.equal(ruleValueText('ADX_DI', 31.24), 'ADX 31.2');
  assert.equal(ruleValueText('DONCHIAN_20', 0.8), '80%');
  assert.equal(ruleValueText('TSMOM_12M', null), null);
  assert.equal(ruleValueText('MACD_SIGNAL', 0), '0.00');
});

test('sharedAxis and rangeBarGeom keep bars inside 0..100 and include zero', () => {
  const a = stats(-2, 0.5, 3);
  const b = stats(-6, -1, 9);
  const axis = sharedAxis([a, b]);
  assert.ok(axis && axis.min < -6 && axis.max > 9);
  const g = rangeBarGeom(a, axis);
  assert.ok(g);
  assert.ok(g.leftPct >= 0 && g.leftPct + g.widthPct <= 100);
  assert.ok(g.medianPct >= g.leftPct && g.medianPct <= g.leftPct + g.widthPct);
  assert.ok(g.zeroPct > 0 && g.zeroPct < 100);
  assert.equal(rangeBarGeom(stats(null, null, null), axis), null);
  assert.equal(sharedAxis([stats(null, null, null)]), null);
});

const band: RangeBand = { horizon: 5, sigma1Low: 95, sigma1High: 105, sigma2Low: 90, sigma2High: 110 };

test('pickBands and bandPct', () => {
  const range = { center: 100, atr14: 2, realizedVol20: null, atrBands: [band], realizedBands: null };
  assert.equal(pickBands(range, 'atr', 5), band);
  assert.equal(pickBands(range, 'atr', 20), null);
  assert.equal(pickBands(range, 'realized', 5), null);
  assert.equal(bandPct(100, 105), 5);
  assert.equal(bandPct(0, 5), null);
});

test('buildOutlookOverlays draws band + level lines over the last bars only', () => {
  const ts = Array.from({ length: 300 }, (_, i) => `2025-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`);
  const levels: TrendKeyLevels = {
    lastSwingHigh: { price: 120, timestamp: ts[10] },
    lastSwingLow: null,
    pivots: { pivot: 100, r1: 1, r2: 2, r3: 3, s1: 1, s2: 2, s3: 3 },
  };
  const labels = { sigma1: '1s', sigma2: '2s', swingHigh: 'H', swingLow: 'L', pivot: 'P' };
  const lines = buildOutlookOverlays(ts, band, levels, labels, 50);
  assert.deepEqual(lines.map((l) => l.id), ['s1h', 's1l', 's2h', 's2l', 'swh', 'pvt']);
  assert.equal(lines[0].timestamps.length, 50);
  assert.ok(lines[0].values.every((v) => v === 105));
  assert.deepEqual(buildOutlookOverlays(['x'], band, levels, labels), []);
  assert.equal(buildOutlookOverlays(ts, null, null, labels).length, 0);
});
