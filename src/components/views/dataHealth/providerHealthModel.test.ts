import assert from 'node:assert/strict';
import test from 'node:test';
import {
  candlesStoredFor,
  lastSyncIso,
  providerUiStatus,
  relativeTime,
  summarizeHealth,
  translateProviderMessage,
} from './providerHealthModel';

const base = { connectionState: 'CONNECTED' as const, credentialsConfigured: true, message: 'ok', lastError: null, lastResult: null };

test('status: running / unconfigured / error / paused', () => {
  assert.equal(providerUiStatus(base), 'RUNNING');
  assert.equal(providerUiStatus({ ...base, connectionState: 'UNCONFIGURED', credentialsConfigured: false }), 'UNCONFIGURED');
  assert.equal(providerUiStatus({ ...base, lastResult: { status: 'SKIPPED_UNCONFIGURED', message: null, at: 'x' } }), 'UNCONFIGURED');
  assert.equal(providerUiStatus({ ...base, connectionState: 'ERROR', lastError: 'HTTP 500' }), 'ERROR');
  assert.equal(providerUiStatus({ ...base, lastResult: { status: 'FAILED', message: 'upstream 500', at: 'x' } }), 'ERROR');
  assert.equal(providerUiStatus({ ...base, lastResult: { status: 'SKIPPED_QUOTA', message: 'Daily cap of 24', at: 'x' } }), 'PAUSED');
  assert.equal(providerUiStatus({ ...base, connectionState: 'ERROR', lastError: 'You have run out of API credits' }), 'PAUSED');
  assert.equal(providerUiStatus({ ...base, connectionState: 'ERROR', lastError: 'HTTP 429' }), 'PAUSED');
});

test('message translation: known cases', () => {
  assert.equal(translateProviderMessage('TWELVEDATA_API_KEY not set in server Secrets.')?.key, 'dh2.msg.noKey');
  assert.equal(translateProviderMessage('This symbol is available starting with the Grow or Venture plan. Consider upgrading now')?.key, 'dh2.msg.tdPlan');
  const credit = translateProviderMessage('You have run out of API credits for the current minute. 34 API credits were used, with the current limit being 8.');
  assert.deepEqual(credit, { key: 'dh2.msg.tdCreditN', params: { n: 8 } });
  assert.equal(translateProviderMessage('run out of API credits')?.key, 'dh2.msg.tdCredit');
  assert.deepEqual(translateProviderMessage('Daily cap of 24 auto-runs reached (free quota guard).'), { key: 'dh2.msg.dailyCap', params: { n: 24 } });
  assert.equal(translateProviderMessage('FAS upstream returned HTTP 500')?.key, 'dh2.msg.upstream');
  assert.equal(translateProviderMessage('Premium endpoint, upgrade required')?.key, 'dh2.msg.fmpPremium');
  assert.equal(translateProviderMessage('run timed out after 600000 ms')?.key, 'dh2.msg.timeout');
});

test('message translation: unknown and empty give null', () => {
  assert.equal(translateProviderMessage('something odd'), null);
  assert.equal(translateProviderMessage(''), null);
  assert.equal(translateProviderMessage(null), null);
});

test('relative time', () => {
  const now = Date.parse('2026-12-09T10:00:00Z');
  assert.deepEqual(relativeTime('2026-12-09T09:55:00Z', now), { key: 'dh2.rel.agoMin', n: 5 });
  assert.deepEqual(relativeTime('2026-12-09T12:00:00Z', now), { key: 'dh2.rel.inHour', n: 2 });
  assert.deepEqual(relativeTime('2026-12-09T09:59:40Z', now), { key: 'dh2.rel.now', n: 0 });
  assert.deepEqual(relativeTime('2026-12-07T10:00:00Z', now), { key: 'dh2.rel.agoDay', n: 2 });
  assert.equal(relativeTime(null, now), null);
  assert.equal(relativeTime('garbage', now), null);
});

test('candles stored and last sync', () => {
  const ds = [
    { source: 'FMP_COMMODITIES:GCUSD', barCount: 10 },
    { source: 'FMP_COMMODITIES:CLUSD', barCount: 5 },
    { source: 'YAHOO_UNOFFICIAL:GC=F', barCount: 7 },
  ];
  assert.equal(candlesStoredFor(ds, 'FMP_COMMODITIES'), 15);
  assert.equal(candlesStoredFor(ds, 'TWELVE_DATA'), 0);
  assert.equal(lastSyncIso({ lastSuccessfulSyncAt: '2026-12-09T08:00:00Z', lastAutoSyncAt: '2026-12-09T09:00:00Z' }), '2026-12-09T09:00:00Z');
  assert.equal(lastSyncIso({ lastSuccessfulSyncAt: null, lastAutoSyncAt: null }), null);
});

test('summary: working count, newest price, limited instruments', () => {
  const s = summarizeHealth(
    [base, { ...base, connectionState: 'ERROR', lastError: 'HTTP 500' }, { ...base, connectionState: 'UNCONFIGURED', credentialsConfigured: false }],
    [
      { symbol: 'GC', quoteSource: 'YAHOO_UNOFFICIAL:GC=F', quoteTimestamp: '2026-12-09T09:00:00Z', dailyBars: 100, monthlyBars: 5 },
      { symbol: 'RC', quoteSource: 'FRED_MACRO:PCOFFOTM', quoteTimestamp: '2026-11-01T00:00:00Z', dailyBars: 0, monthlyBars: 60 },
      { symbol: 'CL', quoteSource: 'FMP_COMMODITIES:CLUSD', quoteTimestamp: null, dailyBars: 200, monthlyBars: 10 },
    ]
  );
  assert.equal(s.working, 1);
  assert.equal(s.total, 2);
  assert.equal(s.optionalUnconfigured, 1);
  assert.equal(s.newestPriceAt, '2026-12-09T09:00:00.000Z');
  assert.deepEqual(s.unofficialSymbols, ['GC']);
  assert.deepEqual(s.monthlySymbols, ['RC']);
});
