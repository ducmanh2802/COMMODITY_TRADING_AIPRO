import test from 'node:test';
import assert from 'node:assert/strict';
import type { CandleDatasetSummary } from '../../contexts/TerminalContext.ts';
import type { MarketQuote } from '../types/market.ts';
import {
  classifyCommodityDataCoverage,
  getAvailableTimeframes,
  hasCandlesForSymbol,
  normalizeSymbolRoot,
  pickFallbackReadySymbols,
} from './dataCoverage.ts';

function makeDataset(symbol: string, timeframe: CandleDatasetSummary['timeframe'], barCount: number): CandleDatasetSummary {
  return {
    symbol,
    exchange: 'ICE',
    timeframe,
    barCount,
    earliestTimestamp: '2025-01-01T00:00:00Z',
    latestTimestamp: '2026-01-01T00:00:00Z',
    importedAt: '2026-01-01T00:00:00Z',
    source: 'Yahoo Finance',
    status: barCount > 0 ? 'HISTORICAL' : 'UNAVAILABLE',
    warnings: [],
  };
}

function makeQuote(symbol: string, price: number | null, kind?: MarketQuote['kind']): MarketQuote {
  return {
    symbol,
    exchange: 'ICE',
    contractMonth: null,
    price,
    bid: null,
    ask: null,
    unit: 'USD/MT',
    currency: 'USD',
    volume: null,
    openInterest: null,
    timestamp: null,
    retrievedAt: '2026-01-01T00:00:00Z',
    status: price !== null ? 'DELAYED' : 'UNAVAILABLE',
    source: 'Test',
    kind,
  };
}

test('normalizeSymbolRoot strips exchange prefixes consistently', () => {
  assert.equal(normalizeSymbolRoot('ICE:KC'), 'KC');
  assert.equal(normalizeSymbolRoot('rc'), 'RC');
  assert.equal(normalizeSymbolRoot(' CBOT:ZC '), 'ZC');
});

test('hasCandlesForSymbol and getAvailableTimeframes check positive bar counts', () => {
  const datasets = [
    makeDataset('ICE:KC', 'D1', 500),
    makeDataset('KC', 'W1', 100),
    makeDataset('ICE:RC', 'D1', 0),
  ];
  assert.equal(hasCandlesForSymbol(datasets, 'KC'), true);
  assert.equal(hasCandlesForSymbol(datasets, 'KC', 'D1'), true);
  assert.equal(hasCandlesForSymbol(datasets, 'KC', 'H4'), false);
  assert.equal(hasCandlesForSymbol(datasets, 'RC', 'D1'), false);
  assert.deepEqual(getAvailableTimeframes(datasets, 'KC'), ['D1', 'W1']);
});

test('pickFallbackReadySymbols prioritizes preferred instruments with available candles', () => {
  const datasets = [
    makeDataset('ZC', 'D1', 400),
    makeDataset('SI', 'D1', 350),
    makeDataset('GC', 'D1', 420),
    makeDataset('CL', 'H4', 120),
  ];
  assert.deepEqual(pickFallbackReadySymbols(datasets, 'D1', ['KC', 'ZC', 'CL', 'GC'], 3), ['ZC', 'GC', 'SI']);
});

test('classifyCommodityDataCoverage distinguishes candles, benchmark-only, and missing data', () => {
  const datasets = [makeDataset('CBOT:ZC', 'D1', 250)];
  const quotes: Record<string, MarketQuote> = {
    ZC: makeQuote('ZC', 450),
    BRN: makeQuote('BRN', 74.5, 'BENCHMARK'),
    RC: makeQuote('RC', null),
  };

  const zc = classifyCommodityDataCoverage(datasets, quotes, 'ZC');
  assert.equal(zc.status, 'CANDLES_READY');
  assert.equal(zc.hasCandles, true);
  assert.equal(zc.hasD1Candles, true);
  assert.equal(zc.barCountD1, 250);

  const brn = classifyCommodityDataCoverage(datasets, quotes, 'BRN');
  assert.equal(brn.status, 'BENCHMARK_ONLY');
  assert.equal(brn.isBenchmarkOnly, true);
  assert.equal(brn.hasCandles, false);

  const rc = classifyCommodityDataCoverage(datasets, quotes, 'RC');
  assert.equal(rc.status, 'NO_DATA');
  assert.equal(rc.hasQuotePrice, false);
});
