import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSignalAlignmentLabel,
  formatMarketRegimeLabel,
  formatStructurePatternLabel,
  formatTrendDirectionLabel,
  formatVolatilityLabel,
  localizeSignalText,
  localizeStrategyDefinition,
} from './technicalLabels.ts';
import type { StrategyDefinition } from '../types/analysis.ts';

test('formatters translate structure, trend, regime, and volatility enums in vi and en', () => {
  assert.equal(formatTrendDirectionLabel('BULLISH', 'vi'), 'Tăng');
  assert.equal(formatTrendDirectionLabel('BEARISH', 'en'), 'Bearish');
  assert.equal(formatStructurePatternLabel('HH_HL', 'vi'), 'Đỉnh cao hơn · Đáy cao hơn (HH/HL)');
  assert.equal(formatMarketRegimeLabel('RANGING', 'vi'), 'Đi ngang / Giằng co');
  assert.equal(formatVolatilityLabel('HIGH', 'vi'), 'Cao');
});

test('evaluateSignalAlignmentLabel detects aligned vs counter-trend vs neutral', () => {
  assert.equal(evaluateSignalAlignmentLabel('LONG', 'up', 'vi').status, 'ALIGNED');
  assert.equal(evaluateSignalAlignmentLabel('LONG', 'up', 'vi').label, 'Thuận xu hướng chính');
  assert.equal(evaluateSignalAlignmentLabel('LONG', 'down', 'vi').status, 'COUNTER');
  assert.equal(evaluateSignalAlignmentLabel('SHORT', 'up', 'en').status, 'COUNTER');
  assert.equal(evaluateSignalAlignmentLabel('NONE', 'up', 'vi').status, 'NEUTRAL');
  assert.equal(evaluateSignalAlignmentLabel('LONG', 'flat', 'vi').status, 'NEUTRAL');
});

test('localizeSignalText converts backend English rationale & invalidation strings to Vietnamese', () => {
  assert.equal(
    localizeSignalText('No qualified setup detected; remain flat.', 'vi'),
    'Chưa có thiết lập đạt chuẩn trên cây nến đóng mới nhất — ưu tiên đứng ngoài quan sát.'
  );
  assert.equal(
    localizeSignalText('EMA20 > EMA50 bullish alignment · ADX 28.4 >= 22', 'vi'),
    'EMA20 > EMA50 đồng thuận tăng · ADX 28.4 >= 22'
  );
  assert.equal(
    localizeSignalText('Close across EMA50 or break of latest confirmed swing.', 'vi'),
    'Đóng nến cắt ngược EMA50 hoặc phá đỉnh/đáy xác nhận.'
  );
  // Leaves English untouched when lang === 'en'
  assert.equal(localizeSignalText('No qualified setup detected; remain flat.', 'en'), 'No qualified setup detected; remain flat.');
});

test('localizeStrategyDefinition translates strategy metadata for Vietnamese rulebook', () => {
  const sample: StrategyDefinition = {
    id: 'TREND_FOLLOWING',
    name: 'Trend Following (EMA 20/50 + ADX)',
    applicableTimeframes: ['D1'],
    requiredIndicators: ['EMA 20'],
    entryConditions: 'English',
    exitConditions: 'English exit',
    stopLossLogic: 'English SL',
    takeProfitLogic: 'English TP',
    invalidationConditions: 'English inv',
  };
  const localized = localizeStrategyDefinition(sample, 'vi');
  assert.ok(localized.name.includes('Theo xu hướng'));
  assert.ok(localized.entryConditions.includes('Giá đóng cửa'));
  assert.equal(localizeStrategyDefinition(sample, 'en').name, sample.name);
});
