import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CommodityCycleSummary,
  CycleTimeframeKey,
  MultiTimeframeCycleState,
} from '../types/cycle';
import type { Scorecard } from '../types/scorecard';
import {
  classifySetupTrendAlignment,
  evaluateCycleSummaryMtf,
  evaluateTrendConsensus,
  matchesMtfMatrixFilter,
  summarizeMarketTrendBreadth,
  type TechnicalTrendInput,
} from './marketTrendEngine';

function makeTf(
  timeframe: CycleTimeframeKey,
  overrides: Partial<MultiTimeframeCycleState> = {}
): MultiTimeframeCycleState {
  return {
    timeframe,
    available: true,
    candleCount: 120,
    phase: 'PHASE_3_MARKUP',
    trendDirection: 'UP',
    lastClose: 500,
    ema20: 490,
    ema50: 470,
    ema200: 450,
    rsi14: 62,
    macdHist: 2.5,
    atrPct: 1.8,
    percentile10Y: 60,
    bbWidthRatio: 1.1,
    volumeRatio: 1.2,
    obv: {
      value: 10000,
      ema: 9200,
      signal: 'ABOVE_EMA',
      divergence: 'NONE',
      lookback: 14,
      emaPeriod: 20,
    },
    summary: '',
    ...overrides,
  };
}

function makeTech(overrides: Partial<TechnicalTrendInput> = {}): TechnicalTrendInput {
  return {
    lastClose: 500,
    ema: { ema20: 490, ema50: 470, ema200: 450 },
    rsi14: 62,
    macd: { histogram: 2.5 },
    adx14: { adx: 31, plusDI: 28, minusDI: 14 },
    marketStructure: {
      mainTrend: 'BULLISH',
      shortTermTrend: 'BULLISH',
      marketRegime: 'TRENDING_UP',
      structurePattern: 'HH_HL',
      supportZones: [485, 470],
      resistanceZones: [520],
      bullishInvalidationLevel: 468,
      bearishInvalidationLevel: null,
    },
    ...overrides,
  };
}

test('evaluateTrendConsensus identifies STRONG_UPTREND when MTF, MA stack, ADX, and HH/HL align', () => {
  const res = evaluateTrendConsensus({
    symbol: 'ZC',
    timeframes: {
      MONTHLY: makeTf('MONTHLY', { trendDirection: 'UP' }),
      WEEKLY: makeTf('WEEKLY', { trendDirection: 'UP' }),
      DAILY: makeTf('DAILY', { trendDirection: 'UP' }),
      H4: makeTf('H4', { available: false, trendDirection: 'UNAVAILABLE', candleCount: 0 }),
    },
    technical: makeTech(),
  });

  assert.equal(res.regime, 'STRONG_UPTREND');
  assert.equal(res.direction, 'up');
  assert.equal(res.hasMtfConflict, false);
  assert.equal(res.alignedCount, 3);
  assert.equal(res.availableTimeframes, 3);
  assert.ok(res.clarityScore !== null && res.clarityScore >= 75);
  assert.equal(res.levels.bullishInvalidation, 468);
  assert.equal(res.pillars.length, 5);
});

test('evaluateTrendConsensus flags PULLBACK_IN_UPTREND when Weekly is UP and Daily is DOWN', () => {
  const res = evaluateTrendConsensus({
    symbol: 'GC',
    timeframes: {
      MONTHLY: makeTf('MONTHLY', { trendDirection: 'UP' }),
      WEEKLY: makeTf('WEEKLY', { trendDirection: 'UP' }),
      DAILY: makeTf('DAILY', { trendDirection: 'DOWN', lastClose: 2600, ema20: 2640, ema50: 2660, rsi14: 41, macdHist: -3.2 }),
      H4: makeTf('H4', { available: false, trendDirection: 'UNAVAILABLE', candleCount: 0 }),
    },
    technical: makeTech({
      lastClose: 2600,
      ema: { ema20: 2640, ema50: 2660, ema200: 2500 },
      rsi14: 41,
      macd: { histogram: -3.2 },
      adx14: { adx: 22, plusDI: 16, minusDI: 24 },
    }),
  });

  assert.equal(res.regime, 'PULLBACK_IN_UPTREND');
  assert.equal(res.hasMtfConflict, true);
  assert.equal(res.pillars[0].tone, 'warning');
});

test('evaluateTrendConsensus identifies STRONG_DOWNTREND cleanly', () => {
  const res = evaluateTrendConsensus({
    symbol: 'CL',
    timeframes: {
      MONTHLY: makeTf('MONTHLY', { trendDirection: 'DOWN', phase: 'PHASE_4_DISTRIBUTION', lastClose: 68, ema20: 72, ema50: 76, ema200: 80 }),
      WEEKLY: makeTf('WEEKLY', { trendDirection: 'DOWN', phase: 'PHASE_4_DISTRIBUTION', lastClose: 68, ema20: 71, ema50: 75, ema200: 79 }),
      DAILY: makeTf('DAILY', { trendDirection: 'DOWN', phase: 'PHASE_4_DISTRIBUTION', lastClose: 68, ema20: 70, ema50: 73, ema200: 77, rsi14: 34, macdHist: -0.9 }),
      H4: makeTf('H4', { available: false, trendDirection: 'UNAVAILABLE', candleCount: 0 }),
    },
    technical: makeTech({
      lastClose: 68,
      ema: { ema20: 70, ema50: 73, ema200: 77 },
      rsi14: 34,
      macd: { histogram: -0.9 },
      adx14: { adx: 33, plusDI: 12, minusDI: 31 },
      marketStructure: {
        mainTrend: 'BEARISH',
        shortTermTrend: 'BEARISH',
        marketRegime: 'TRENDING_DOWN',
        structurePattern: 'LH_LL',
        supportZones: [65],
        resistanceZones: [71.5],
        bullishInvalidationLevel: null,
        bearishInvalidationLevel: 73.5,
      },
    }),
  });

  assert.equal(res.regime, 'STRONG_DOWNTREND');
  assert.equal(res.direction, 'down');
  assert.equal(res.levels.bearishInvalidation, 73.5);
});

test('evaluateTrendConsensus returns UNAVAILABLE when no timeframes or close exist', () => {
  const res = evaluateTrendConsensus({
    symbol: 'RC',
    timeframes: null,
    technical: null,
  });

  assert.equal(res.regime, 'UNAVAILABLE');
  assert.equal(res.direction, 'unavailable');
  assert.equal(res.clarityScore, null);
});

function makeScorecard(
  symbol: string,
  category: string,
  trendLevel: 'STRONG_UP' | 'UP' | 'SIDEWAYS' | 'DOWN' | 'STRONG_DOWN' | null,
  clarity: number | null
): Scorecard {
  return {
    instrumentId: `${symbol}_ID`,
    exchangeSymbol: symbol,
    productName: symbol,
    vietnameseName: symbol,
    category,
    generatedAt: '2026-12-09T00:00:00Z',
    price: { value: 100, status: 'CURRENT', source: 'TEST', sourceQuality: 'OFFICIAL', asOf: null, changePct: null, note: null },
    dimensions: [
      trendLevel
        ? {
            id: 'trend',
            status: 'OK',
            level: trendLevel,
            label: { vi: trendLevel, en: trendLevel },
            score: 70,
            metrics: [],
            explanation: { vi: '', en: '' },
            source: 'TEST',
            asOf: null,
          }
        : {
            id: 'trend',
            status: 'UNAVAILABLE',
            level: null,
            label: null,
            score: null,
            metrics: [],
            explanation: { vi: '', en: '' },
            source: 'NONE',
            asOf: null,
          },
    ],
    overall: {
      trendClarity: { score: clarity, level: clarity && clarity >= 67 ? 'CLEAR' : 'MODERATE', label: { vi: '', en: '' }, explanation: { vi: '', en: '' } },
      volatilityRisk: { score: 40, level: 'MEDIUM', label: { vi: '', en: '' }, explanation: { vi: '', en: '' } },
      dimensionsUsed: trendLevel ? ['trend'] : [],
      dimensionsExcluded: [],
    },
    dataQuality: {
      level: 'GOOD',
      label: { vi: 'OK', en: 'OK' },
      quoteStatus: 'CURRENT',
      quoteSource: 'TEST',
      historyOrigin: 'SQLITE',
      historySource: 'TEST',
      historyQuality: 'OFFICIAL',
      historyBars: 250,
      historyFrom: null,
      historyTo: null,
    },
    disclaimer: { vi: '', en: '' },
  };
}

test('summarizeMarketTrendBreadth computes overall breadth, sector bias, and clarity leaders', () => {
  const cards = [
    makeScorecard('CL', 'ENERGY', 'STRONG_UP', 92),
    makeScorecard('NG', 'ENERGY', 'UP', 75),
    makeScorecard('ZC', 'AGRICULTURE', 'STRONG_DOWN', 88),
    makeScorecard('ZW', 'AGRICULTURE', 'DOWN', 64),
    makeScorecard('GC', 'METALS', 'SIDEWAYS', 20),
    makeScorecard('RC', 'SOFT_COMMODITIES', null, null),
  ];

  const summary = summarizeMarketTrendBreadth(cards);
  assert.equal(summary.total, 6);
  assert.equal(summary.analyzed, 5);
  assert.equal(summary.up, 2);
  assert.equal(summary.down, 2);
  assert.equal(summary.flat, 1);
  assert.equal(summary.unavailable, 1);
  assert.equal(summary.topUptrends[0].exchangeSymbol, 'CL');
  assert.equal(summary.topDowntrends[0].exchangeSymbol, 'ZC');

  const energy = summary.sectors.find((s) => s.category === 'ENERGY');
  const agri = summary.sectors.find((s) => s.category === 'AGRICULTURE');
  assert.equal(energy?.bias, 'BULLISH');
  assert.equal(agri?.bias, 'BEARISH');
});

function makeCycleSummary(
  symbol: string,
  mtfDirections?: CommodityCycleSummary['mtfDirections'],
  mtfMetrics?: CommodityCycleSummary['mtfMetrics']
): CommodityCycleSummary {
  return {
    instrument: {
      id: `CBOT:${symbol}`,
      exchange: 'CBOT',
      exchangeSymbol: symbol,
      productName: symbol,
      category: 'AGRICULTURE',
      isMvxListed: true,
      contractMonth: null,
      contractYear: null,
      mxvMapping: null,
      enabled: true,
      specification: {
        contractSize: 5000,
        contractSizeUnit: 'bushels',
        quotationUnit: 'cents/bushel',
        minimumTickSize: 0.25,
        tickValue: 12.5,
        tradingCurrency: 'USD',
        expirationDate: null,
        firstNoticeDate: null,
        tradingHoursTimezone: 'America/Chicago',
        tradingHoursSummary: '',
        marginRequirement: null,
        marginCurrency: null,
        settlementMethod: 'PHYSICAL',
        dataSource: 'TEST',
        verificationStatus: 'VERIFIED',
      },
    },
    quote: {
      symbol,
      exchange: 'CBOT',
      price: 450,
      currency: 'USD',
      unit: 'cents/bushel',
      timestamp: '2026-12-09T00:00:00Z',
      retrievedAt: '2026-12-09T00:00:00Z',
      source: 'TEST',
      status: 'HISTORICAL',
      contractMonth: null,
      bid: null,
      ask: null,
      volume: null,
      openInterest: null,
    },
    cyclePhase: 'PHASE_3_MARKUP',
    cyclePhaseLabelVi: 'Tăng trưởng',
    bottomScore: 55,
    bottomClassification: 'NEUTRAL',
    modelConfidenceScore: 70,
    opportunityScore: 65,
    percentile10Y: 48,
    returns: { w1: 1.5, m1: 4.2, m3: 9.0, m6: 12.0, y1: 18.0, y3: null, y5: null, y10: null },
    supplyDemandBias: 'TIGHTENING',
    cotNetPctOi: 12,
    cotIndex: 62,
    lastUpdated: '2026-12-09T00:00:00Z',
    dataStatus: 'HISTORICAL',
    missingInputs: [],
    mtfDirections,
    mtfMetrics,
  };
}

test('evaluateCycleSummaryMtf evaluates MTF regime from summary directions & MA metrics', () => {
  const upSum = makeCycleSummary(
    'ZC',
    { MONTHLY: 'UP', WEEKLY: 'UP', DAILY: 'UP', H4: 'UNAVAILABLE' },
    { dailyClose: 450, dailyEma20: 440, dailyEma50: 425, dailyEma200: 410, dailyRsi14: 61, dailyMacdHist: 1.4 }
  );
  const upRes = evaluateCycleSummaryMtf(upSum);
  assert.equal(upRes.regime, 'STRONG_UPTREND');
  assert.equal(matchesMtfMatrixFilter(upRes, 'ALIGNED_UP'), true);
  assert.equal(matchesMtfMatrixFilter(upRes, 'PULLBACK_UP'), false);

  const pullbackSum = makeCycleSummary(
    'GC',
    { MONTHLY: 'UP', WEEKLY: 'UP', DAILY: 'DOWN', H4: 'DOWN' },
    { dailyClose: 2600, dailyEma20: 2640, dailyEma50: 2655, dailyEma200: 2510, dailyRsi14: 41, dailyMacdHist: -2.1 }
  );
  const pbRes = evaluateCycleSummaryMtf(pullbackSum);
  assert.equal(pbRes.regime, 'PULLBACK_IN_UPTREND');
  assert.equal(matchesMtfMatrixFilter(pbRes, 'PULLBACK_UP'), true);
  assert.equal(matchesMtfMatrixFilter(pbRes, 'ALIGNED_UP'), false);

  const emptyRes = evaluateCycleSummaryMtf({
    ...makeCycleSummary('RC', { MONTHLY: 'UNAVAILABLE', WEEKLY: 'UNAVAILABLE', DAILY: 'UNAVAILABLE', H4: 'UNAVAILABLE' }),
    quote: {
      symbol: 'RC',
      exchange: 'ICE',
      price: null,
      currency: 'USD',
      unit: 'USD/mt',
      timestamp: null,
      retrievedAt: '2026-12-09T00:00:00Z',
      source: 'NONE',
      status: 'UNAVAILABLE',
      contractMonth: null,
      bid: null,
      ask: null,
      volume: null,
      openInterest: null,
    },
  });
  assert.equal(emptyRes.regime, 'UNAVAILABLE');
  const quoteOnlyRes = evaluateCycleSummaryMtf(
    makeCycleSummary('RC', { MONTHLY: 'UNAVAILABLE', WEEKLY: 'UNAVAILABLE', DAILY: 'UNAVAILABLE', H4: 'UNAVAILABLE' })
  );
  assert.equal(quoteOnlyRes.regime, 'UNAVAILABLE');
  assert.equal(quoteOnlyRes.clarityScore, null);
});

test('classifySetupTrendAlignment distinguishes aligned, counter-trend, sideways, and unknown', () => {
  assert.equal(classifySetupTrendAlignment('LONG', 'up'), 'ALIGNED');
  assert.equal(classifySetupTrendAlignment('LONG', 'down'), 'COUNTER_TREND');
  assert.equal(classifySetupTrendAlignment('SHORT', 'down'), 'ALIGNED');
  assert.equal(classifySetupTrendAlignment('SHORT', 'up'), 'COUNTER_TREND');
  assert.equal(classifySetupTrendAlignment('LONG', 'flat'), 'SIDEWAYS');
  assert.equal(classifySetupTrendAlignment('SHORT', 'unavailable'), 'UNKNOWN');
});

