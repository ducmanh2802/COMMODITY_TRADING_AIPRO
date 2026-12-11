import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  classifyYahooFreshness,
  lastSparkClose,
  parseYahooDailyCandles,
  parseYahooIntradayCandles,
  parseYahooWeeklyCandles,
  YAHOO_CONTRACT_LABEL,
  YAHOO_SYMBOL_MAP,
  YAHOO_USER_AGENT,
  YahooFinanceAdapter,
  yahooUnitConversion,
  type YahooAdapterOptions,
} from './yahooAdapter.ts';
import { labelBrentSpot, ProviderRegistry } from './registry.ts';
import { InMemoryCandleRepository } from '../storage/candleRepository.ts';
import { INITIAL_INSTRUMENTS } from '../data/instruments.ts';
import { historicalCandleStore } from '../services/candleStore.ts';
import { loadEngineCandles } from '../services/engineCandles.ts';
import { CONTINUOUS_CONTRACT_CODE } from '../storage/candleRepository.ts';

/** One real response (see __fixtures__/yahoo/README.md for URL and fetch time). */
const FIXTURE_TEXT = readFileSync(
  fileURLToPath(new URL('./__fixtures__/yahoo/ZC_F_5d_1d.json', import.meta.url)),
  'utf8'
);
const fixture = () => JSON.parse(FIXTURE_TEXT);
const FIXTURE_MARKET_TIME_MS = 1794938279 * 1000; // 2026-11-17T17:57:59Z
const MIN = 60_000;

const OTHER_KEYS = [
  'TWELVEDATA_API_KEY',
  'FMP_API_KEY',
  'COMMODITIES_API_KEY',
  'ALPHAVANTAGE_API_KEY',
  'EIA_API_KEY',
  'USDA_API_KEY',
  'MXV_API_KEY',
  'MXV_API_URL',
  'MARKET_DATA_PROVIDER_URL',
  'MARKET_DATA_PROVIDER_KEY',
];

async function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const all: Record<string, string | undefined> = { ...Object.fromEntries(OTHER_KEYS.map((k) => [k, undefined])), ...vars };
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(all)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** ZC fixture re-labelled for another symbol (exchange/currency/price), for multi-symbol tests. */
function variant(symbol: string, exchangeName: string, currency: string, price: number) {
  const body = fixture();
  Object.assign(body.chart.result[0].meta, { symbol, exchangeName, currency, regularMarketPrice: price });
  return body;
}

interface Harness {
  options: YahooAdapterOptions;
  calls: Array<{ url: string; userAgent: string | null }>;
  sleeps: number[];
  clock: { t: number };
}

function harness(
  respond: (url: string, callIndex: number) => Response | Promise<Response>,
  startMs = FIXTURE_MARKET_TIME_MS + 12 * MIN
): Harness {
  const calls: Harness['calls'] = [];
  const sleeps: number[] = [];
  const clock = { t: startMs };
  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, userAgent: headers.get('user-agent') });
    return respond(url, calls.length - 1);
  };
  return {
    calls,
    sleeps,
    clock,
    options: {
      fetchFn,
      useBatch: false, // legacy per-symbol chart path; batch (spark) is covered by its own tests below
      now: () => clock.t,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.t += ms;
      },
    },
  };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

test('disabled by default: no fetch, UNAVAILABLE quote, UNCONFIGURED health, registry ignores Yahoo', async () => {
  await withEnv({ YAHOO_ENABLED: undefined }, async () => {
    const h = harness(() => json(fixture()));
    const adapter = new YahooFinanceAdapter(h.options);
    const q = await adapter.getQuote('ZC');
    assert.equal(q.status, 'UNAVAILABLE');
    assert.equal(q.price, null);
    assert.match(q.statusReason ?? '', /YAHOO_ENABLED=true/);
    const candles = await adapter.getCandles('ZC');
    assert.equal(candles.candles.length, 0);
    const health = await adapter.getProviderStatus();
    assert.equal(health.connectionState, 'UNCONFIGURED');
    assert.equal(health.sourceQuality, 'UNOFFICIAL');

    const registry = new ProviderRegistry({ yahoo: h.options });
    const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
    const rq = await registry.getQuoteForInstrument(zc);
    assert.notEqual(rq.sourceQuality, 'UNOFFICIAL');
    assert.equal(h.calls.length, 0, 'no request may leave the server while disabled');
  });

  await withEnv({ YAHOO_ENABLED: 'yes' }, async () => {
    const h = harness(() => json(fixture()));
    const q = await new YahooFinanceAdapter(h.options).getQuote('ZC');
    assert.equal(q.status, 'UNAVAILABLE', 'only the literal "true" enables the adapter');
    assert.equal(h.calls.length, 0);
  });
});

test('real ZC=F fixture: price in cents/bushel with market timestamp, DELAYED → STALE, never CURRENT', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness(() => json(fixture()));
    const adapter = new YahooFinanceAdapter(h.options);
    const q = await adapter.getQuote('ZC');
    assert.equal(h.calls.length, 1);
    assert.match(h.calls[0].url, /^https:\/\/query1\.finance\.yahoo\.com\/v8\/finance\/chart\/ZC%3DF\?range=1d&interval=1d$/);
    assert.equal(h.calls[0].userAgent, YAHOO_USER_AGENT);
    assert.equal(q.price, 448.75, 'Yahoo USX (cents) == our cents/bushel: no conversion');
    assert.equal(q.unit, 'cents/bushel');
    assert.equal(q.timestamp, '2026-11-17T17:57:59.000Z', 'regularMarketTime, not retrieval time');
    assert.equal(q.status, 'DELAYED');
    assert.equal(q.delayMinutes, 10);
    assert.equal(q.sourceQuality, 'UNOFFICIAL');
    assert.equal(q.contract, YAHOO_CONTRACT_LABEL);
    assert.equal(q.source, 'YAHOO_UNOFFICIAL:ZC=F');
    assert.equal(q.bid, null);
    assert.equal(q.ask, null);
    assert.equal(q.openInterest, null);
    assert.equal(q.volume, 168915);
    assert.equal(q.contractMonth, '2026-12', 'contract month parsed from meta.shortName (Dec-2026)');
    assert.equal(q.contractLabel, 'Dec-2026');

    // Cached for 15 s: no second request.
    h.clock.t += 10_000;
    const cached = await adapter.getQuote('ZC');
    assert.equal(h.calls.length, 1, 'served from cache');
    assert.equal(cached.status, 'DELAYED');

    // Beyond delay (10 min) + CBOT grain margin (30 min), in session: same market timestamp is now STALE.
    h.clock.t = FIXTURE_MARKET_TIME_MS + 41 * MIN;
    const later = await adapter.getQuote('ZC');
    assert.equal(h.calls.length, 2, 'cache expired → refetched');
    assert.equal(later.status, 'STALE');
    assert.equal(later.price, 448.75);
    assert.equal(later.timestamp, q.timestamp);
  });
});

test('freshness thresholds account for the declared exchange delay', () => {
  const ts = '2026-11-17T17:00:00.000Z';
  const at = (minutes: number) => Date.parse(ts) + minutes * MIN;
  assert.equal(classifyYahooFreshness(ts, 10, at(0)), 'DELAYED', 'even a zero-age Yahoo quote is never CURRENT');
  assert.equal(classifyYahooFreshness(ts, 10, at(25)), 'DELAYED');
  assert.equal(classifyYahooFreshness(ts, 10, at(25.1)), 'STALE');
  assert.equal(classifyYahooFreshness(ts, 30, at(44)), 'DELAYED');
  assert.equal(classifyYahooFreshness(ts, 30, at(46)), 'STALE');
  assert.equal(classifyYahooFreshness(null, 10, at(0)), 'UNAVAILABLE');
  assert.equal(classifyYahooFreshness(ts, 10, at(-1)), 'INVALID', 'future market timestamp');
  // Outside the reported trading period the last price is STALE even if recent.
  const period = { start: at(-600) / 1000, end: at(5) / 1000 };
  assert.equal(classifyYahooFreshness(ts, 10, at(6), period), 'STALE');
  assert.equal(classifyYahooFreshness(ts, 10, at(4), period), 'DELAYED');
});

test('unit conversion: cents vs dollars per symbol, explicit refusal otherwise', async () => {
  assert.deepEqual(yahooUnitConversion('USX', 'cents/bushel'), { ok: true, factor: 1, note: 'Yahoo USX matches cents/bushel; no conversion.' });
  const toUsd = yahooUnitConversion('USX', 'USD/lb');
  assert.ok(toUsd.ok && toUsd.factor === 0.01);
  const toCents = yahooUnitConversion('USD', 'cents/lb');
  assert.ok(toCents.ok && toCents.factor === 100);
  assert.equal(yahooUnitConversion('EUR', 'USD/MT').ok, false);
  assert.equal(yahooUnitConversion(undefined, 'USD/MT').ok, false);
  assert.equal(yahooUnitConversion('USD', 'index points').ok, false);

  // Every mapped symbol's recorded Yahoo currency is consistent with our quotationUnit (factor 1).
  for (const [sym, m] of Object.entries(YAHOO_SYMBOL_MAP)) {
    const inst = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === sym);
    assert.ok(inst, `instrument ${sym} exists`);
    const conv = yahooUnitConversion(m.expectedCurrency, inst.specification.quotationUnit);
    assert.ok(conv.ok && conv.factor === 1, `${sym}: Yahoo ${m.expectedCurrency} vs ${inst.specification.quotationUnit}`);
  }

  // Runtime: Yahoo changing ZC=F to USD (unit no longer confirmed) is refused, not guessed.
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness(() => json(variant('ZC=F', 'CBT', 'USD', 4.4875)));
    const q = await new YahooFinanceAdapter(h.options).getQuote('ZC');
    assert.equal(q.status, 'INVALID');
    assert.equal(q.price, null);
    assert.match(q.statusReason ?? '', /currency "USD", expected "USX"/);

    const h2 = harness(() => json(variant('ZC=F', 'NYM', 'USX', 448)));
    const q2 = await new YahooFinanceAdapter(h2.options).getQuote('ZC');
    assert.equal(q2.status, 'INVALID');
    assert.match(q2.statusReason ?? '', /exchange "NYM", expected "CBT"/);
  });
});

test('unsupported instruments (RC, FEF) are refused with a reason and never fetched', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness(() => json(fixture()));
    const adapter = new YahooFinanceAdapter(h.options);
    for (const sym of ['RC', 'FEF']) {
      const q = await adapter.getQuote(sym);
      assert.equal(q.status, 'UNAVAILABLE', sym);
      assert.equal(q.price, null);
      assert.match(q.statusReason ?? '', /^DATA_UNAVAILABLE — UNSUPPORTED|UNSUPPORTED/, sym);
      const inst = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === sym)!;
      assert.equal(adapter.supports(inst), false);
    }
    assert.match(YahooFinanceAdapter.unsupportedReason('RC'), /404/);
    assert.match(YahooFinanceAdapter.unsupportedReason('TRU'), /Rubber/);
    assert.match(YahooFinanceAdapter.unsupportedReason('FEF'), /NOT substituted/);
    assert.equal(h.calls.length, 0);
  });
});

const fx = (name: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`./__fixtures__/yahoo/${name}`, import.meta.url)), 'utf8'));
/** 2026-12-10T11:20Z: NYMEX/ICE session in progress, last complete daily bar is 2026-12-09. */
const NOW_1210_MS = Date.parse('2026-12-10T11:20:00Z');

test('mapping: BZ=F -> BRN (reference), CT=F -> CT, TIO=F -> TIO (daily only); FEF never uses TIO=F', () => {
  assert.equal(YAHOO_SYMBOL_MAP.BRN.yahooSymbol, 'BZ=F');
  assert.match(YAHOO_SYMBOL_MAP.BRN.referenceNote ?? '', /KHÔNG phải hợp đồng ICE Brent/);
  assert.equal(YAHOO_SYMBOL_MAP.CT.yahooSymbol, 'CT=F');
  assert.equal(YAHOO_SYMBOL_MAP.CT.expectedExchangeName, 'NYB');
  assert.equal(YAHOO_SYMBOL_MAP.TIO.yahooSymbol, 'TIO=F');
  assert.equal(YAHOO_SYMBOL_MAP.TIO.dailyOnly, true);
  assert.equal(YahooFinanceAdapter.mappingFor('FEF'), null);
  const a = new YahooFinanceAdapter({});
  const by = (s: string) => INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === s)!;
  assert.ok(a.supports(by('TIO')) && !a.supportsLiveQuote(by('TIO')) && !a.supportsIntraday(by('TIO')));
  assert.ok(a.supportsLiveQuote(by('BRN')) && !a.supportsIntraday(by('BRN')));
  assert.ok(a.supportsIntraday(by('CT')));
  assert.equal(a.supports(by('FEF')), false);
});

test('BRN: BZ=F quote is UNOFFICIAL, delayed and labelled as a NYMEX reference, not ICE Brent', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const body = fx('BZ_F_1mo_1d.json');
    const h = harness(() => json(body), body.chart.result[0].meta.regularMarketTime * 1000 + 5 * MIN);
    const q = await new YahooFinanceAdapter(h.options).getQuote('BRN');
    assert.equal(q.source, 'YAHOO_UNOFFICIAL:BZ=F');
    assert.equal(q.sourceQuality, 'UNOFFICIAL');
    assert.equal(q.status, 'DELAYED');
    assert.equal(q.price, body.chart.result[0].meta.regularMarketPrice);
    assert.ok((q.price ?? 0) < 100, 'futures price, not the Dated Brent spot 101.36');
    assert.match(q.statusReason ?? '', /BZ=F là Brent NYMEX/);
  });
});

test('CT: CT=F fixture (NYB / USX) maps to ICE cotton in cents/lb', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const body = fx('CT_F_1mo_1d.json');
    const h = harness(() => json(body), body.chart.result[0].meta.regularMarketTime * 1000 + 5 * MIN);
    const q = await new YahooFinanceAdapter(h.options).getQuote('CT');
    assert.equal(q.price, body.chart.result[0].meta.regularMarketPrice);
    assert.equal(q.unit, 'cents/lb');
    assert.equal(q.status, 'DELAYED');
    // Yahoo flipping CT=F back to another exchange (as on 2026-11-17) is refused, not guessed.
    const wrong = fx('CT_F_1mo_1d.json');
    wrong.chart.result[0].meta.exchangeName = 'NYM';
    const h2 = harness(() => json(wrong), body.chart.result[0].meta.regularMarketTime * 1000 + 5 * MIN);
    const q2 = await new YahooFinanceAdapter(h2.options).getQuote('CT');
    assert.equal(q2.status, 'INVALID');
  });
});

test('TIO: stale meta price (161.91, 2021) is never used; quote is the last complete daily close, HISTORICAL', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const body = fx('TIO_F_1mo_1d.json');
    assert.equal(body.chart.result[0].meta.regularMarketPrice, 161.91);
    const h = harness(() => json(body), NOW_1210_MS);
    const adapter = new YahooFinanceAdapter(h.options);
    const q = await adapter.getQuote('TIO');
    assert.notEqual(q.price, 161.91);
    assert.ok(Math.abs((q.price ?? 0) - 91.46) < 0.01, `got ${q.price}`);
    assert.equal(q.status, 'HISTORICAL');
    assert.equal(q.timestamp, '2026-12-09T00:00:00.000Z');
    assert.equal(q.sourceQuality, 'UNOFFICIAL');
    assert.match(q.statusReason ?? '', /last COMPLETE daily close dated 2026-12-09/);
    assert.match(q.statusReason ?? '', /không phải hợp đồng SGX FEF/);
    // Too old (a dead series) is refused.
    const h2 = harness(() => json(body), Date.parse('2027-01-20T00:00:00Z'));
    const q2 = await new YahooFinanceAdapter(h2.options).getQuote('TIO');
    assert.equal(q2.price, null);
  });
});

test('precedence: TIO daily Yahoo close outranks the monthly benchmark; BRN spot from EIA/FRED is labelled', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    historicalCandleStore.clearAll();
    const body = fx('TIO_F_1mo_1d.json');
    const h = harness(() => json(body), NOW_1210_MS);
    const registry = new ProviderRegistry({ yahoo: h.options });
    const tio = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'TIO')!;
    const q = await registry.getQuoteForInstrument(tio);
    assert.equal(q.source, 'YAHOO_UNOFFICIAL:TIO=F');
    assert.notEqual(q.kind, 'BENCHMARK');
    assert.equal(q.timestamp, '2026-12-09T00:00:00.000Z');
  });
  const brn = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'BRN')!;
  const spot = labelBrentSpot(brn, {
    symbol: 'BRN', exchange: 'ICE', contractMonth: null, price: 101.36, bid: null, ask: null, volume: null,
    openInterest: null, currency: 'USD', unit: 'USD/barrel', source: 'EIA_V2:BRENT',
    timestamp: '2026-12-08T00:00:00.000Z', retrievedAt: '2026-12-10T11:00:00.000Z', status: 'HISTORICAL',
    statusReason: 'Last close from imported D1 CSV dataset (not a live feed).',
  });
  assert.match(spot.statusReason ?? '', /Brent SPOT/);
  assert.equal(spot.price, 101.36);
  assert.equal(labelBrentSpot(brn, { ...spot, source: 'YAHOO_UNOFFICIAL:BZ=F', statusReason: 'x' }).statusReason, 'x');
});

test('polite rate limit (≤1 req/s, serialised) and retry with backoff on 429/5xx', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness((url) =>
      url.includes('CL%3DF') ? json(variant('CL=F', 'NYM', 'USD', 86.38)) : json(fixture())
    );
    const adapter = new YahooFinanceAdapter(h.options);
    const [zc, cl] = await Promise.all([adapter.getQuote('ZC'), adapter.getQuote('CL')]);
    assert.equal(zc.price, 448.75);
    assert.equal(cl.price, 86.38);
    assert.equal(cl.unit, 'USD/barrel');
    assert.equal(cl.delayMinutes, 30);
    assert.equal(h.calls.length, 2);
    assert.deepEqual(h.sleeps, [1000], 'second request waited for the 1 s spacing');

    // 429 (Retry-After 2 s) → 503 (backoff 2^1 s) → 200.
    const r = harness((_url, i) =>
      i === 0 ? json({}, 429, { 'retry-after': '2' }) : i === 1 ? json({}, 503) : json(fixture())
    );
    const q = await new YahooFinanceAdapter(r.options).getQuote('ZC');
    assert.equal(q.price, 448.75);
    assert.equal(r.calls.length, 3);
    assert.deepEqual(r.sleeps, [2000, 2000]);

    // Persistent 5xx: gives up after maxRetries, fails closed.
    const f = harness(() => json({}, 500));
    const failing = new YahooFinanceAdapter({ ...f.options, maxRetries: 2, backoffBaseMs: 500 });
    const fq = await failing.getQuote('ZC');
    assert.equal(fq.status, 'UNAVAILABLE');
    assert.equal(fq.price, null);
    assert.match(fq.statusReason ?? '', /HTTP 500 after 3 attempt/);
    assert.equal(f.calls.length, 3);
    // backoff 500 → rate-limit top-up 500 (1 s spacing still applies to retries) → backoff 1000.
    assert.deepEqual(f.sleeps, [500, 500, 1000]);
    assert.equal((await failing.getProviderStatus()).connectionState, 'DEGRADED');

    // 404 is not retried.
    const n = harness(() => json({ chart: { result: null, error: { code: 'Not Found', description: 'No data found' } } }, 404));
    const nq = await new YahooFinanceAdapter(n.options).getQuote('ZC');
    assert.equal(nq.status, 'UNAVAILABLE');
    assert.equal(n.calls.length, 1);
  });
});

test('daily candles from the real fixture: exchange-local dates, in-progress session bar dropped', () => {
  const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
  const result = fixture().chart.result[0];
  const during = parseYahooDailyCandles(result, zc, YAHOO_SYMBOL_MAP.ZC, FIXTURE_MARKET_TIME_MS);
  assert.ok(during.ok);
  assert.deepEqual(
    during.candles.map((c) => [c.timestamp, c.close]),
    [
      ['2026-11-12T00:00:00.000Z', 442.5],
      ['2026-11-13T00:00:00.000Z', 445.5],
      ['2026-11-16T00:00:00.000Z', 448.75],
    ]
  );
  assert.equal(during.dropped, 1);
  assert.ok(during.candles.every((c) => c.openInterest === null && c.status === 'HISTORICAL'));

  const after = parseYahooDailyCandles(result, zc, YAHOO_SYMBOL_MAP.ZC, Date.parse('2026-11-18T06:00:00Z'));
  assert.ok(after.ok);
  assert.equal(after.candles.length, 4);
});

test('registry: Yahoo is last in the live chain; STALE fallback; syncAll persists a VENDOR_YAHOO series', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
    const h = harness(() => json(fixture()));
    const registry = new ProviderRegistry({ yahoo: h.options });
    const q = await registry.getQuoteForInstrument(zc);
    assert.equal(q.status, 'DELAYED');
    assert.equal(q.sourceQuality, 'UNOFFICIAL');
    assert.equal(q.price, 448.75);

    // Market closed / beyond delay margin: last price shown as STALE with its timestamp.
    const s = harness(() => json(fixture()), FIXTURE_MARKET_TIME_MS + 3 * 60 * MIN);
    const staleRegistry = new ProviderRegistry({ yahoo: s.options });
    const sq = await staleRegistry.getQuoteForInstrument(zc);
    assert.equal(sq.status, 'STALE');
    assert.equal(sq.price, 448.75);
    assert.equal(sq.timestamp, '2026-11-17T17:57:59.000Z');

    const health = await registry.getAllHealth();
    const yahoo = health.find((p) => p.providerId === 'YAHOO_UNOFFICIAL');
    assert.ok(yahoo);
    assert.equal(yahoo.dataStatus, 'DELAYED');

    const repo = new InMemoryCandleRepository();
    const d = harness((url) => {
      assert.match(url, /range=2y&interval=1d$/);
      return json(fixture());
    }, Date.parse('2026-11-18T06:00:00Z'));
    const syncRegistry = new ProviderRegistry({ candles: repo, yahoo: d.options });
    const res = await syncRegistry.syncAll({ symbol: 'ZC' });
    const outcome = res.outcomes.find((o) => o.providerId === 'YAHOO_UNOFFICIAL');
    assert.equal(outcome?.status, 'CONNECTED');
    const persisted = res.persistence.find((p) => p.providerId === 'YAHOO_UNOFFICIAL');
    assert.equal(persisted?.status, 'PERSISTED');
    assert.equal(persisted?.contractCode, 'VENDOR_YAHOO');
    assert.equal(persisted?.rowsWritten, 4);
    const [ds] = await repo.listDatasets({ instrumentId: 'CBOT:ZC' });
    assert.equal(ds.contractCode, 'VENDOR_YAHOO');
    assert.equal(ds.sourceQuality, 'UNOFFICIAL');
    assert.equal(ds.priceUnit, 'cents/bushel');
  });
});

test('quotes are stale-while-revalidate: slow Yahoo never blocks, one refresh per symbol, labels stay honest', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    // Earlier tests persist ZC candles into the process-wide store; start from a truly cold cache.
    historicalCandleStore.clearAll();
    const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
    let release!: () => void;
    let gate = new Promise<void>((r) => (release = r));
    const h = harness(async () => {
      await gate;
      return json(fixture());
    });
    const registry = new ProviderRegistry({ yahoo: h.options, yahooQuoteWaitMs: 20 });

    // Cold cache, Yahoo hanging: answer quickly without a price, never DELAYED/CURRENT.
    const started = performance.now();
    const [a, b] = await Promise.all([registry.getQuoteForInstrument(zc), registry.getQuoteForInstrument(zc)]);
    assert.ok(performance.now() - started < 1000, 'did not wait for Yahoo');
    for (const q of [a, b]) {
      assert.equal(q.price, null);
      assert.notEqual(q.status, 'DELAYED');
      assert.notEqual(q.status, 'CURRENT');
    }
    assert.equal(h.calls.length, 1, 'concurrent requests share one background refresh');

    // Refresh lands in the background; the next read is served from cache.
    release();
    await registry.waitForBackgroundRefreshes();
    const warm = await registry.getQuoteForInstrument(zc);
    assert.equal(warm.status, 'DELAYED');
    assert.equal(warm.price, 448.75);
    assert.equal(h.calls.length, 1);

    // TTL expired and the market timestamp is now beyond delay + margin: the cached price is returned
    // immediately, re-labelled STALE (not DELAYED), while a refresh runs in the background.
    gate = new Promise<void>((r) => (release = r));
    h.clock.t = FIXTURE_MARKET_TIME_MS + 45 * MIN;
    const stale = await registry.getQuoteForInstrument(zc);
    assert.equal(stale.status, 'STALE');
    assert.equal(stale.price, 448.75);
    assert.equal(stale.timestamp, '2026-11-17T17:57:59.000Z', 'market timestamp, not retrieval time');
    assert.match(stale.statusReason ?? '', /refreshing in background/);
    assert.equal(h.calls.length, 2);
    release();
    await registry.waitForBackgroundRefreshes();
  });
});

test('failed background refresh backs off instead of refetching on every request', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
    const h = harness(() => json({}, 500));
    const adapter = new YahooFinanceAdapter({ ...h.options, maxRetries: 0 });
    const first = await adapter.getQuoteStaleWhileRevalidate(zc, 1000);
    assert.equal(first.quote.price, null);
    assert.equal(h.calls.length, 1);
    const second = await adapter.getQuoteStaleWhileRevalidate(zc, 1000);
    assert.equal(second.quote.price, null);
    assert.match(second.quote.statusReason ?? '', /paused after failure/);
    assert.equal(h.calls.length, 1, 'no new request during the back-off window');
    h.clock.t += 61_000;
    await adapter.getQuoteStaleWhileRevalidate(zc, 1000);
    assert.equal(h.calls.length, 2, 'retried after one TTL');
  });
});

test('T33: Yahoo history backfills 10y then refreshes incrementally; engineCandles serves it; CSV keeps priority', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
    const urls: string[] = [];
    const nowMs = Date.parse('2026-11-18T06:00:00Z');
    const h = harness((url) => {
      urls.push(url);
      return json(fixture());
    }, nowMs);
    const repo = new InMemoryCandleRepository();
    const registry = new ProviderRegistry({ candles: repo, yahoo: h.options });

    const first = await registry.syncYahooHistory([zc], () => nowMs);
    assert.equal(first.enabled, true);
    assert.match(urls[0], /range=10y&interval=1d$/);
    assert.equal(first.results[0].status, 'PERSISTED');
    assert.equal(first.results[0].rowsWritten, 4);

    const second = await registry.syncYahooHistory([zc], () => nowMs);
    assert.match(urls[1], /range=1mo&interval=1d$/); // incremental: history exists
    assert.equal(second.results[0].status, 'UP_TO_DATE');
    assert.equal(second.results[0].rowsWritten, 0);

    const [ds] = await repo.listDatasets({ instrumentId: zc.id });
    assert.match(ds.sourceLabel, /NOT roll-adjusted/);
    assert.match(ds.sourceLabel, /UNOFFICIAL/);

    const served = await loadEngineCandles(repo, zc, 'D1');
    assert.equal(served.origin, 'SQLITE');
    assert.equal(served.candles.length, 4);
    assert.ok(served.meta?.warnings.some((w) => /NOT roll-adjusted/.test(w)));

    // CSV (CONTINUOUS) series takes priority over Yahoo once it exists.
    await repo.commitImport(
      {
        ...ds,
        id: 'csv-1',
        contractCode: CONTINUOUS_CONTRACT_CODE,
        sourceLabel: 'csv',
        sourceQuality: 'USER_IMPORTED' as typeof ds.sourceQuality,
        rowCount: 1,
        firstTimestamp: '2026-11-10T00:00:00.000Z',
        lastTimestamp: '2026-11-10T00:00:00.000Z',
      },
      [{ timestampMs: Date.parse('2026-11-10T00:00:00Z'), open: 1, high: 2, low: 1, close: 2, volume: null, openInterest: null }],
      'append'
    );
    const csv = await loadEngineCandles(repo, zc, 'D1');
    assert.equal(csv.candles.length, 1);
  });
  // Disabled: no fetch, nothing persisted.
  await withEnv({ YAHOO_ENABLED: undefined }, async () => {
    const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
    const h = harness(() => assert.fail('must not fetch'));
    const registry = new ProviderRegistry({ candles: new InMemoryCandleRepository(), yahoo: h.options });
    assert.equal((await registry.syncYahooHistory([zc])).enabled, false);
  });
});

test('getCandles warms quoteCache on valid metadata and skips cache on invalid exchange/currency', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness(() => json(fixture()));
    const adapter = new YahooFinanceAdapter(h.options);

    const candleRes = await adapter.getCandles('ZC', 'D1', undefined, undefined, { range: '2y' });
    assert.equal(candleRes.status, 'HISTORICAL');
    assert.equal(h.calls.length, 1);

    // Subsequent getQuote hits warmed quoteCache with zero additional network requests
    const quoteRes = await adapter.getQuote('ZC');
    assert.equal(quoteRes.price, 448.75);
    assert.equal(quoteRes.status, 'DELAYED');
    assert.equal(h.calls.length, 1, 'getQuote served from cache warmed by getCandles');

    // Invalid exchange in meta -> candles still invalid/or quote NOT warmed
    const bad = harness(() => json(variant('ZC=F', 'NYM', 'USX', 448.75)));
    const badAdapter = new YahooFinanceAdapter(bad.options);
    await badAdapter.getCandles('ZC', 'D1');
    assert.equal(bad.calls.length, 1);
    const qAfterBad = await badAdapter.getQuote('ZC');
    assert.equal(bad.calls.length, 2, 'invalid meta did not warm quoteCache');
    assert.equal(qAfterBad.status, 'INVALID');
  });
});

// ---- T42: batch spark refresh ----------------------------------------------------------------------
const SPARK = () =>
  JSON.parse(
    readFileSync(fileURLToPath(new URL('./__fixtures__/yahoo/spark_ZC_GC_1d_1m.json', import.meta.url)), 'utf8')
  );
const SPARK_ZC_TIME_MS = 1795173900 * 1000; // last non-null ZC bar in the fixture

function sparkHarness(opts: { chartPrice?: number; sparkBody?: unknown; sparkStatus?: number } = {}) {
  const h = harness((url) => {
    if (url.includes('/v8/finance/spark')) return json(opts.sparkBody ?? SPARK(), opts.sparkStatus ?? 200);
    const sym = decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
    const base = sym === 'GC=F' ? variant('GC=F', 'CMX', 'USD', opts.chartPrice ?? 3588.2) : variant(sym, 'CBT', 'USX', opts.chartPrice ?? 450.5);
    return json(base);
  }, SPARK_ZC_TIME_MS + 2 * MIN);
  h.options.useBatch = true;
  return h;
}

test('lastSparkClose takes the last non-null close and its own bar time', () => {
  const last = lastSparkClose(SPARK()['ZC=F']);
  assert.deepEqual(last, { price: 450.5, time: 1795173900 });
  assert.equal(lastSparkClose({ timestamp: [1], close: [null] }), null);
  assert.equal(lastSparkClose(undefined), null);
});

test('batch: one spark request refreshes all symbols; metadata validated once and cached for hours', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = sparkHarness();
    const adapter = new YahooFinanceAdapter(h.options);
    const q = await adapter.getQuote('ZC');
    assert.equal(q.price, 450.5);
    assert.equal(q.timestamp, new Date(SPARK_ZC_TIME_MS).toISOString());
    assert.equal(q.status, 'DELAYED');
    assert.equal(q.sourceQuality, 'UNOFFICIAL');
    const spark1 = h.calls.filter((c) => c.url.includes('/spark'));
    assert.equal(spark1.length, 1);
    assert.match(spark1[0].url, /ZC%3DF/);
    assert.match(spark1[0].url, /GC%3DF/);
    // Another symbol is served from the same batch: no extra spark request.
    const gc = await adapter.getQuote('GC');
    assert.equal(gc.price, 3588.2);
    assert.equal(h.calls.filter((c) => c.url.includes('/spark')).length, 1);

    // After the 15 s TTL: one more spark request, but no more chart (metadata cached).
    const chartsBefore = h.calls.filter((c) => c.url.includes('/chart/')).length;
    h.clock.t += 16_000;
    await adapter.getQuote('ZC');
    assert.equal(h.calls.filter((c) => c.url.includes('/spark')).length, 2);
    assert.equal(h.calls.filter((c) => c.url.includes('/chart/')).length, chartsBefore);
    // Metadata older than 3 h is re-validated.
    h.clock.t += 3 * 3_600_000 + 1;
    await adapter.getQuote('ZC');
    assert.ok(h.calls.filter((c) => c.url.includes('/chart/')).length > chartsBefore);
  });
});

test('batch: spark vs chart deviation >2% is INVALID (no price), within tolerance is accepted', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const bad = sparkHarness({ chartPrice: 500 }); // spark 450.5 vs 500 = ~10%
    const q = await new YahooFinanceAdapter(bad.options).getQuote('ZC');
    assert.equal(q.status, 'INVALID');
    assert.equal(q.price, null);
    assert.match(q.statusReason ?? '', /cross-check/);
    const ok = sparkHarness({ chartPrice: 452 }); // 0.3%
    assert.equal((await new YahooFinanceAdapter(ok.options).getQuote('ZC')).price, 450.5);
  });
});

test('batch: spark failure falls back to the per-symbol chart path', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = sparkHarness({ sparkStatus: 500 });
    const q = await new YahooFinanceAdapter({ ...h.options, maxRetries: 0 }).getQuote('ZC');
    assert.equal(q.price, 450.5); // from chart regularMarketPrice
    assert.ok(h.calls.some((c) => c.url.includes('/spark')));
  });
});

test('batch: wrong exchange in chart metadata refuses the quote', async () => {
  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness((url) =>
      url.includes('/spark') ? json(SPARK()) : json(variant('ZC=F', 'NYM', 'USX', 450.5)), SPARK_ZC_TIME_MS + 2 * MIN);
    h.options.useBatch = true;
    const q = await new YahooFinanceAdapter(h.options).getQuote('ZC');
    assert.equal(q.status, 'INVALID');
    assert.equal(q.price, null);
  });
});

test('multi-timeframe: parseYahooIntradayCandles drops unclosed trailing bars; H4 & W1 resample > 20 sessions without look-ahead', async () => {
  const zc = INITIAL_INSTRUMENTS.find((i) => i.exchangeSymbol === 'ZC')!;
  const startSec = Math.floor(Date.parse('2026-10-01T00:00:00Z') / 1000);
  // 100 hourly bars (= 25+ H4 bars) + 1 currently forming trailing bar
  const timestamps = Array.from({ length: 101 }, (_, i) => startSec + i * 3600);
  const opens = timestamps.map((_, i) => 440 + i * 0.1);
  const closes = opens.map((o) => o + 0.4);
  const highs = closes.map((c) => c + 0.3);
  const lows = opens.map((o) => o - 0.3);
  const volumes = timestamps.map(() => 500);

  const h1Body = {
    chart: {
      result: [
        {
          meta: {
            symbol: 'ZC=F',
            exchangeName: 'CBT',
            currency: 'USX',
            regularMarketPrice: 450.4,
            regularMarketTime: startSec + 100 * 3600 + 1800,
          },
          timestamp: timestamps,
          indicators: { quote: [{ open: opens, high: highs, low: lows, close: closes, volume: volumes }] },
        },
      ],
    },
  };
  // Clock is 30m into bar #100 -> bar #100 is not yet closed, bars 0..99 are closed
  const nowMs = (startSec + 100 * 3600 + 1800) * 1000;
  const parsedH1 = parseYahooIntradayCandles(h1Body.chart.result[0], zc, YAHOO_SYMBOL_MAP.ZC, 'H1', 3600, nowMs);
  assert.ok(parsedH1.ok);
  assert.equal(parsedH1.candles.length, 100);
  assert.equal(parsedH1.dropped, 1);

  await withEnv({ YAHOO_ENABLED: 'true' }, async () => {
    const h = harness((url) => {
      if (url.includes('interval=1h')) return json(h1Body);
      return json(fixture());
    }, nowMs);
    const adapter = new YahooFinanceAdapter(h.options);
    const h1 = await adapter.getCandles('ZC', 'H1');
    assert.equal(h1.status, 'HISTORICAL');
    assert.equal(h1.candles.length, 100);

    // H4 fetches 1h range=3mo and deterministically aggregates 100 H1 bars into 25 H4 bars (> 20)
    const h4 = await adapter.getCandles('ZC', 'H4');
    assert.equal(h4.status, 'HISTORICAL');
    assert.ok(h4.candles.length > 20, `expected >20 H4 sessions, got ${h4.candles.length}`);
    assert.equal(h4.candles[0].timeframe, 'H4');

    // Sync D1 + H1 into SQLite -> loadEngineCandles serves D1, H1, resampled W1, and resampled H4 from SQLite
    const repo = new InMemoryCandleRepository();
    const d1Start = Date.parse('2026-01-05T00:00:00Z');
    const d1Ts = Array.from({ length: 160 }, (_, i) => Math.floor((d1Start + i * 86_400_000) / 1000));
    const d1Body = {
      chart: {
        result: [
          {
            meta: {
              symbol: 'ZC=F',
              exchangeName: 'CBT',
              currency: 'USX',
              gmtoffset: 0,
              regularMarketPrice: 450.5,
              regularMarketTime: Math.floor(nowMs / 1000),
            },
            timestamp: d1Ts,
            indicators: {
              quote: [
                {
                  open: d1Ts.map(() => 440),
                  high: d1Ts.map(() => 445),
                  low: d1Ts.map(() => 438),
                  close: d1Ts.map(() => 442),
                  volume: d1Ts.map(() => 1000),
                },
              ],
            },
          },
        ],
      },
    };
    const multiH = harness((url) => (url.includes('interval=1h') ? json(h1Body) : json(d1Body)), nowMs);
    const registry = new ProviderRegistry({ candles: repo, yahoo: multiH.options });
    const syncRes = await registry.syncYahooHistory([zc], () => nowMs, { timeframes: ['D1', 'H1'] });
    assert.equal(syncRes.results.length, 2);
    assert.ok(syncRes.results.every((r) => r.status === 'PERSISTED'));

    const loadedW1 = await loadEngineCandles(repo, zc, 'W1');
    assert.equal(loadedW1.origin, 'SQLITE');
    assert.ok(loadedW1.candles.length > 20, `expected >20 W1 sessions from 160 D1 bars, got ${loadedW1.candles.length}`);

    const loadedH4 = await loadEngineCandles(repo, zc, 'H4');
    assert.equal(loadedH4.origin, 'SQLITE');
    assert.ok(loadedH4.candles.length > 20, `expected >20 H4 sessions from 100 H1 bars, got ${loadedH4.candles.length}`);
  });

  // parseYahooWeeklyCandles drops an in-progress week bar
  const weekSec = Math.floor(Date.parse('2026-11-16T00:00:00Z') / 1000);
  const w1Parsed = parseYahooWeeklyCandles(
    {
      meta: { symbol: 'ZC=F', exchangeName: 'CBT', currency: 'USX', gmtoffset: 0 },
      timestamp: [weekSec - 7 * 86_400, weekSec],
      indicators: { quote: [{ open: [440, 442], high: [446, 448], low: [439, 441], close: [443, 445], volume: [100, 120] }] },
    },
    zc,
    YAHOO_SYMBOL_MAP.ZC,
    Date.parse('2026-11-18T12:00:00Z')
  );
  assert.ok(w1Parsed.ok);
  assert.equal(w1Parsed.candles.length, 1);
  assert.equal(w1Parsed.dropped, 1);
});
