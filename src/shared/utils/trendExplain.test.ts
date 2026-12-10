import test from 'node:test';
import assert from 'node:assert/strict';
import type { TrendBoardRow, TrendRuleId } from '../types/analysis';
import { explainTrendRow } from './trendExplain';

const IDS: TrendRuleId[] = ['PRICE_VS_EMA50', 'PRICE_VS_EMA200', 'EMA20_SLOPE', 'ADX_DI', 'MACD_SIGNAL', 'DONCHIAN_20', 'TSMOM_12M'];
const stats = (h: number, n: number, pctUp: number | null) => ({
  horizon: h, n, pctUp, medianPct: 0.5, p10Pct: -3, p90Pct: 4, lowSample: n < 30,
});

function row(over: Partial<TrendBoardRow> & { dirs?: Array<'up' | 'down' | 'flat' | 'na'>; label?: 'UP' | 'DOWN' | 'SIDEWAYS'; score?: number; c20?: number; u20?: number; n?: number } = {}): TrendBoardRow {
  const dirs = over.dirs ?? ['down', 'down', 'down', 'down', 'up', 'flat', 'down'];
  const values = [-0.03, -0.06, -0.9, 25, 0.4, 0.5, -0.1];
  const label = over.label ?? 'DOWN';
  const n = over.n ?? 759;
  const { dirs: _d, label: _l, score: _s, c20: _c, u20: _u, n: _n, ...rest } = over;
  void [_d, _l, _s, _c, _u, _n];
  return {
    symbol: 'CL', exchange: 'NYMEX', name: 'Crude Oil', timeframe: 'D1', hasData: true, reason: null, status: 'HISTORICAL',
    sourceQuality: null, source: 'x', rollUnadjusted: false, completeCandleCount: 800, lastClose: 70, lastTimestamp: '2025-01-01T00:00:00Z',
    vote: {
      rules: IDS.map((id, i) => ({ id, direction: dirs[i], value: dirs[i] === 'na' ? null : values[i] })),
      ups: 1, downs: 5, flats: 1, availableRules: 7, score: over.score ?? -3, label, strength: 'moderate',
    },
    baseRates: {
      bucket: label,
      conditional: { h5: stats(5, n, 50), h20: stats(20, n, over.c20 ?? 63) },
      unconditional: { h5: stats(5, 900, 50), h20: stats(20, 900, over.u20 ?? 57) },
      overlappingWindows: true, inSampleOnly: true,
    },
    edgeH5: 0, edgeH20: (over.c20 ?? 63) - (over.u20 ?? 57), band20: { low: 66, high: 74 }, swingHigh: 76, swingLow: 65,
    ...rest,
  };
}

test('DOWN with higher-than-normal up rate: "does not last" wording (small edge handled separately)', () => {
  const t = explainTrendRow(row({ c20: 70, u20: 57 }), 'vi').text;
  assert.match(t, /Xu hướng: Giảm vừa \(−3\/7\)/);
  assert.match(t, /Giá dưới cả EMA50 và EMA200/);
  assert.match(t, /ADX 25 với −DI trội/);
  assert.match(t, /ngược chiều xu hướng chung/);
  assert.match(t, /70% số lần \(mức bình thường 57%, n=759\)/);
  assert.match(t, /thường không kéo dài/);
});

test('small edge (<5 points) says the vote had little predictive value', () => {
  const t = explainTrendRow(row({ c20: 59, u20: 57 }), 'vi').text;
  assert.match(t, /Chênh lệch chỉ 2 điểm %/);
  assert.match(t, /gần như không có giá trị dự đoán/);
  assert.doesNotMatch(t, /không kéo dài/);
  const en = explainTrendRow(row({ c20: 59, u20: 57 }), 'en').text;
  assert.match(en, /little predictive value/);
});

test('DOWN with lower-than-normal up rate: continuation wording; UP mirrors', () => {
  assert.match(explainTrendRow(row({ c20: 45, u20: 57 }), 'vi').text, /thường đi cùng đà giảm tiếp/);
  const up = explainTrendRow(row({ label: 'UP', score: 4, dirs: ['up', 'up', 'up', 'up', 'up', 'up', 'up'], c20: 70, u20: 57 }), 'vi').text;
  assert.match(up, /đi cùng đà tăng tiếp/);
  const upBad = explainTrendRow(row({ label: 'UP', score: 4, dirs: ['up', 'up', 'up', 'up', 'up', 'up', 'up'], c20: 45, u20: 57 }), 'vi').text;
  assert.match(upBad, /không kéo dài/);
});

test('low sample is stated', () => {
  assert.match(explainTrendRow(row({ n: 12 }), 'vi').text, /Mẫu ít \(n<30\), số liệu không đáng tin/);
  assert.match(explainTrendRow(row({ n: 12 }), 'en').text, /Small sample \(n<30\)/);
});

test('data caveats: unofficial Yahoo and roll-unadjusted', () => {
  const t = explainTrendRow(row({ sourceQuality: 'UNOFFICIAL', rollUnadjusted: true }), 'vi').text;
  assert.match(t, /Yahoo không chính thức/);
  assert.match(t, /chưa điều chỉnh roll/);
  const plain = explainTrendRow(row(), 'vi').text;
  assert.doesNotMatch(plain, /Yahoo/);
});

test('never phrased as advice; missing data is not fabricated', () => {
  const vi = explainTrendRow(row(), 'vi').text;
  assert.doesNotMatch(vi, /\b(nên mua|nên bán|hãy mua|hãy bán)\b/i);
  assert.match(vi, /không phải dự báo hay khuyến nghị/);
  const en = explainTrendRow(row(), 'en').text;
  assert.doesNotMatch(en, /\b(you should|buy now|sell now)\b/i);
  const none = explainTrendRow(row({ hasData: false, vote: null, baseRates: null, reason: 'DATA_UNAVAILABLE - none', reasonCode: 'TOO_FEW_BARS' }), 'vi');
  assert.equal(none.sections.length, 1);
  assert.match(none.text, /chưa đủ nến đã đóng/);
  assert.doesNotMatch(none.text, /DATA_UNAVAILABLE/);
  assert.doesNotMatch(none.text, /\d%/);
});

test('missing base rates and n/a rules degrade gracefully', () => {
  const t = explainTrendRow(row({ baseRates: null, dirs: ['down', 'down', 'down', 'down', 'up', 'flat', 'na'] }), 'vi').text;
  assert.match(t, /chưa đủ dữ liệu để thống kê/);
  assert.match(t, /Chưa đủ lịch sử để tính động lượng 12 tháng/);
});

test('roll-adjusted headline: raw label shown as not adjusted for contract roll', () => {
  const vi = explainTrendRow(row({ rollAdjusted: true, rawLabel: 'UP' }), 'vi').text;
  assert.match(vi, /chưa điều chỉnh cuộn hợp đồng: Tăng/);
  const en = explainTrendRow(row({ rollAdjusted: true, rawLabel: 'UP' }), 'en').text;
  assert.match(en, /not adjusted for contract roll: Up/);
  assert.doesNotMatch(explainTrendRow(row(), 'vi').text, /cuộn hợp đồng/);
});
