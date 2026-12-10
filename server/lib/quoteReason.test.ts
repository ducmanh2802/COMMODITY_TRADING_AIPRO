import assert from 'node:assert/strict';
import test from 'node:test';
import type { MarketCandle } from '../../src/shared/types/market.ts';
import type { InstrumentDefinition } from '../../src/shared/types/instrument.ts';
import { computeScorecard } from '../services/scorecard/scorecardService.ts';
import { historyFallbackNote, stripUnconfiguredNote } from './quoteReason.ts';

const CME = 'CME_DATAMINE_API_KEY not configured on server. Official licensing required for CME/CBOT/COMEX feeds.';

test('stripUnconfiguredNote removes the CME key note, keeps other text', () => {
  assert.equal(stripUnconfiguredNote(CME), null);
  assert.equal(stripUnconfiguredNote(`DATA_UNAVAILABLE — ${CME}`), null);
  assert.equal(stripUnconfiguredNote(`Yahoo delayed ~10 min. ${CME}`), 'Yahoo delayed ~10 min.');
  assert.equal(stripUnconfiguredNote('Yahoo delayed ~10 min.'), 'Yahoo delayed ~10 min.');
  assert.equal(stripUnconfiguredNote(undefined), null);
});

test('historyFallbackNote names the source and date', () => {
  assert.match(historyFallbackNote('Yahoo D1', '2026-12-09'), /2026-12-09.*Yahoo D1/);
});

const inst = { id: 'T:X', exchangeSymbol: 'X', exchange: 'T', productName: 'T', category: 'AGRICULTURE', specification: { minimumTickSize: 1, tickValue: 1, tradingCurrency: 'USD' } } as unknown as InstrumentDefinition;
const noCot = { available: false, reason: { vi: 'x', en: 'x' }, reportDate: null, expectedReleaseDate: null, openInterest: null, mmNet: null, mmNetPctOi: null, mmChange: null, cotIndex: null, cotIndexWeeks: null, producerNet: null, stale: false, source: 'CFTC COT', weeksStored: 0 };
const bar = { timestamp: '2026-12-09T00:00:00.000Z', open: 10, high: 11, low: 9, close: 10, volume: 1, source: 'T', isComplete: true } as unknown as MarketCandle;
const unavailable = { symbol: 'X', exchange: 'T', contractMonth: null, price: null, bid: null, ask: null, volume: null, openInterest: null, currency: 'USD', unit: 'u', source: 'CME_GROUP', timestamp: null, retrievedAt: 'x', status: 'UNAVAILABLE', statusReason: CME } as never;

test('scorecard: stored-history price does not inherit the CME key note; unavailable keeps it', () => {
  const history = { candles: [bar], origin: 'SQLITE' as const, source: 'Yahoo D1', quality: 'UNOFFICIAL' };
  const withBar = computeScorecard({ inst, quote: unavailable, now: new Date('2026-12-10T00:00:00Z'), cot: noCot, history });
  assert.equal(withBar.price.status, 'HISTORICAL');
  assert.ok(!/CME_DATAMINE/.test(withBar.price.note ?? ''));
  assert.match(withBar.price.note ?? '', /Yahoo D1/);
  const none = computeScorecard({ inst, quote: unavailable, now: new Date('2026-12-10T00:00:00Z'), cot: noCot, history: { candles: [], origin: 'SQLITE' as const, source: null, quality: null } });
  assert.equal(none.price.value, null);
  assert.match(none.price.note ?? '', /CME_DATAMINE_API_KEY/);
});
