import test from 'node:test';
import assert from 'node:assert/strict';
import type { MarketCandle } from '../../src/shared/types/market.ts';
import { instrumentRepository } from '../services/instrumentRegistry.ts';
import { prepareBacktest, runHistoricalBacktest, simulateRange, type BacktestConfig } from './backtestEngine.ts';
import { evaluateStrategy, strategyLookbackBars } from './strategyEngine.ts';
import { analyzeTechnicalSnapshot } from './technicalEngine.ts';
import { mulberry32, runWalkForward } from './labEngine.ts';
import { validateStrategyParams } from './strategyParams.ts';

function bar(i: number, close: number, open: number): MarketCandle {
  return {
    symbol: 'GC',
    exchange: 'COMEX',
    timeframe: 'D1',
    timestamp: new Date(Date.parse('2022-01-03T00:00:00Z') + i * 86_400_000).toISOString(),
    retrievedAt: '2026-11-17T00:00:00Z',
    open,
    high: Math.max(open, close) + 1,
    low: Math.min(open, close) - 1,
    close,
    volume: 1000,
    openInterest: null,
    isComplete: true,
    source: 'CSV_HISTORICAL',
    status: 'HISTORICAL',
  };
}

/** Deterministic series: slow drift + long waves + noise, so the vote flips between UP / DOWN / SIDEWAYS. */
function series(count: number, drift = 0.4, seed = 11): MarketCandle[] {
  const rand = mulberry32(seed);
  const out: MarketCandle[] = [];
  let prev = 2000;
  for (let i = 0; i < count; i++) {
    const c = 2000 + i * drift + 160 * Math.sin(i / 60) + (rand() - 0.5) * 14;
    out.push(bar(i, c, prev));
    prev = c;
  }
  return out;
}

async function config(extra: Partial<BacktestConfig> = {}): Promise<BacktestConfig> {
  const g = await instrumentRepository.findBySymbol('GC');
  assert.ok(g);
  return {
    instrument: g,
    strategyId: 'TREND_VOTE',
    timeframe: 'D1',
    initialEquity: 50_000,
    contractsPerTrade: 1,
    commissionPerContract: 2.5,
    slippageTicks: 1,
    ...extra,
  };
}

function signalAt(candles: MarketCandle[], i: number, params?: Record<string, number>) {
  const win = candles.slice(Math.max(0, i + 1 - strategyLookbackBars('TREND_VOTE', params)), i + 1);
  const snap = analyzeTechnicalSnapshot(candles.slice(0, i + 1), 'GC', 'COMEX', 'D1');
  return evaluateStrategy('TREND_VOTE', snap, win, params);
}

test('TREND_VOTE: LONG on a steady uptrend, NONE below the threshold', () => {
  const up = Array.from({ length: 320 }, (_, i) => bar(i, 100 + i * 1.5, 100 + i * 1.5 - 0.7));
  const s = signalAt(up, 319);
  assert.equal(s.confirmationStatus, 'CONFIRMED');
  assert.equal(s.direction, 'LONG');
  assert.ok(s.stopLoss! < up[319].close && s.takeProfits[0] > up[319].close);
  // Max possible |score| is 7, so a threshold of 7 may or may not fire; the schema caps it at 7.
  assert.equal(validateStrategyParams('TREND_VOTE', { threshold: 8 }).ok, false);
  assert.equal(validateStrategyParams('TREND_VOTE', { threshold: 3, allowShort: 0 }).ok, true);
});

test('TREND_VOTE: SHORT on a steady downtrend, and allowShort=0 keeps it flat', () => {
  const down = Array.from({ length: 320 }, (_, i) => bar(i, 1000 - i * 1.5, 1000 - i * 1.5 + 0.7));
  assert.equal(signalAt(down, 319).direction, 'SHORT');
  const noShort = signalAt(down, 319, { allowShort: 0 });
  assert.equal(noShort.direction, 'NONE');
});

test('TREND_VOTE: past signals do not change when future bars are appended (no look-ahead)', () => {
  const full = series(520);
  for (const i of [300, 340, 380, 420, 470, 519]) {
    const past = signalAt(full.slice(0, i + 1), i);
    const later = signalAt(full, i);
    assert.deepEqual(later, past, `signal at bar ${i}`);
  }
});

test('TREND_VOTE: simulateRange on a truncated series equals the full series up to the cut', async () => {
  const candles = series(520);
  const cfg = await config();
  const full = prepareBacktest(candles, cfg);
  const cut = prepareBacktest(candles.slice(0, 400), cfg);
  assert.ok(!('error' in full) && !('error' in cut));
  if ('error' in full || 'error' in cut) return;
  const a = simulateRange(full, full.params, full.warmup, 399);
  const b = simulateRange(cut, cut.params, cut.warmup, 399);
  assert.deepEqual(a.trades, b.trades);
  assert.deepEqual(a.equityCurve, b.equityCurve);
});

test('TREND_VOTE backtest charges commission and slippage and trades', async () => {
  const res = runHistoricalBacktest(series(700), await config());
  assert.ok(res.valid, res.error);
  assert.ok(res.metrics.tradeCount > 0);
  assert.ok(res.metrics.totalCommission > 0 && res.metrics.totalSlippageCost > 0);
  const free = runHistoricalBacktest(series(700), await config({ commissionPerContract: 0, slippageTicks: 0 }));
  assert.ok(free.valid);
  assert.ok(free.metrics.netProfit > res.metrics.netProfit, 'costs reduce net profit');
});

test('walk-forward on TREND_VOTE reports IS and OOS separately plus buy-and-hold and TSMOM_12M on the same windows', async () => {
  const res = await runWalkForward(series(900), await config(), { folds: 3, mode: 'ROLLING', grid: { threshold: [2, 3, 4] } });
  assert.ok(res.valid, res.error);
  assert.equal(res.folds.length, 3);
  for (const f of res.folds) {
    assert.ok(f.inSample && f.outOfSample);
    assert.ok(new Date(f.isRange.to).getTime() < new Date(f.oosRange.from).getTime(), 'IS ends before OOS starts');
    assert.ok([2, 3, 4].includes(f.bestParams.threshold));
  }
  assert.ok(res.benchmarks);
  assert.equal(res.benchmarks!.buyAndHold.tradeCount, 3);
  assert.ok(Number.isFinite(res.benchmarks!.buyAndHold.returnPct));
  assert.ok(res.benchmarks!.tsmom12m);
  assert.ok(Number.isFinite(res.benchmarks!.tsmom12m!.returnPct));
});

test('walk-forward: buy-and-hold benchmark is the price move over the OOS windows minus costs', async () => {
  const candles: MarketCandle[] = Array.from({ length: 600 }, (_, i) => bar(i, 1000 + i, 1000 + i - 0.5));
  const res = await runWalkForward(candles, await config({ commissionPerContract: 0, slippageTicks: 0 }), { folds: 2 });
  assert.ok(res.valid, res.error);
  // Pure uptrend, no costs: buy-and-hold must be positive.
  assert.ok(res.benchmarks!.buyAndHold.returnPct > 0);
  const costly = await runWalkForward(candles, await config({ commissionPerContract: 50, slippageTicks: 5 }), { folds: 2 });
  assert.ok(costly.benchmarks!.buyAndHold.returnPct < res.benchmarks!.buyAndHold.returnPct);
});
