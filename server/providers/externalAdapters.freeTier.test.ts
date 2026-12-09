// Free-tier correctness (recorded-shape fixtures; test-only, NOT real prices): payload shapes follow the
// providers' official docs (Alpha Vantage commodities, EIA API v2, USDA QuickStats, FMP /stable).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALPHA_VANTAGE_DAILY_FUNCTIONS,
  AlphaVantageAdapter,
  EiaEnergyAdapter,
  FmpCommoditiesAdapter,
  TwelveDataAdapter,
  isTwelveDataFreeSymbol,
  syncConfiguredProviders,
  selectUsdaProductionSeries,
} from './externalAdapters.ts';

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return fn().finally(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

test('Alpha Vantage: only WTI/BRENT/NATURAL_GAS are daily; monthly-only functions are never requested nor stored as D1', async () => {
  assert.deepEqual([...ALPHA_VANTAGE_DAILY_FUNCTIONS].sort(), ['BRENT', 'NATURAL_GAS', 'WTI']);
  await withEnv({ ALPHAVANTAGE_API_KEY: 'k' }, async () => {
    const urls: string[] = [];
    const mockFetch: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ unit: 'dollars per barrel', data: [{ date: '2026-08-01', value: '70.5' }] }), { status: 200 });
    };
    const adapter = new AlphaVantageAdapter(mockFetch);
    const coffee = await adapter.getCandles('RC'); // COFFEE: monthly only
    assert.equal(coffee.status, 'UNAVAILABLE');
    assert.equal(coffee.candles.length, 0);
    assert.equal(urls.length, 0, 'no API credit spent on an unsupported daily request');
    const wti = await adapter.getCandles('CL');
    assert.equal(wti.candles.length, 1);
    assert.match(urls[0], /function=WTI&interval=daily/);
    const list = await adapter.getInstruments();
    assert.ok(list.includes('CL') && !list.includes('RC'));
  });
});

test('Alpha Vantage: free-quota message (Information) fails closed', async () => {
  await withEnv({ ALPHAVANTAGE_API_KEY: 'k' }, async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ Information: 'Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day.' }), { status: 200 });
    const res = await new AlphaVantageAdapter(mockFetch).getCandles('CL');
    assert.equal(res.status, 'UNAVAILABLE');
    assert.equal(res.candles.length, 0);
  });
});

test('EIA: weekly gas storage is requested for Lower 48 only (R48), so latest/previous come from one region', async () => {
  await withEnv({ EIA_API_KEY: 'k' }, async () => {
    const urls: string[] = [];
    const mockFetch: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ response: { data: [] } }), { status: 200 });
    };
    await new EiaEnergyAdapter(mockFetch).syncWeeklyInventories();
    const ng = urls.find((u) => u.includes('natural-gas/stor/wkly'));
    assert.ok(ng);
    assert.ok(ng.includes('facets[duoarea][]=R48') && ng.includes('facets[process][]=SWO'));
  });
});

test('FMP: plain-text premium/limit body (non-JSON) fails closed with a readable reason', async () => {
  await withEnv({ FMP_API_KEY: 'k' }, async () => {
    const mockFetch: typeof fetch = async () => new Response('Premium Endpoint: this endpoint is not available under your current subscription', { status: 402 });
    const adapter = new FmpCommoditiesAdapter(mockFetch);
    const q = await adapter.getQuote('GC');
    assert.equal(q.status, 'UNAVAILABLE');
    assert.equal(q.price, null);
    assert.match(q.statusReason ?? '', /402/);
    const c = await adapter.getCandles('GC');
    assert.equal(c.status, 'UNAVAILABLE');
    assert.match(c.reason ?? '', /402/);
  });
});

test('USDA QuickStats: keeps one comparable series, one row per year, skips suppressed values', () => {
  const rows = selectUsdaProductionSeries(
    [
      { year: '2025', Value: '4,300,000,000', unit_desc: 'BU', short_desc: 'SOYBEANS - PRODUCTION, MEASURED IN BU', load_time: '2026-01-12 12:00:00.000' },
      { year: '2025', Value: '9,999', unit_desc: 'TONS', short_desc: 'SOYBEANS, OIL TYPE - PRODUCTION, MEASURED IN TONS', load_time: '2026-01-12 12:00:00.000' },
      { year: '2025', Value: '(D)', unit_desc: 'BU', short_desc: 'SOYBEANS - PRODUCTION, MEASURED IN BU', load_time: '2026-01-12 12:00:00.000' },
      { year: '2024', Value: '4,100,000,000', unit_desc: 'BU', short_desc: 'SOYBEANS - PRODUCTION, MEASURED IN BU', load_time: '2025-01-10 12:00:00.000' },
    ],
    'SOYBEANS'
  );
  assert.deepEqual(rows.map((r) => [r.year, r.val]), [[2025, 4_300_000_000], [2024, 4_100_000_000]]);
  assert.equal(rows[0].loadDate, '2026-01-12');
});

test('USDA QuickStats: without a known headline series, falls back to the shortest short_desc of the newest year', () => {
  const rows = selectUsdaProductionSeries(
    [
      { year: '2025', Value: '10', unit_desc: 'BU', short_desc: 'OATS - PRODUCTION, MEASURED IN BU' },
      { year: '2025', Value: '20', unit_desc: 'BU', short_desc: 'OATS, SPRING - PRODUCTION, MEASURED IN BU' },
      { year: '2024', Value: '9', unit_desc: 'BU', short_desc: 'OATS - PRODUCTION, MEASURED IN BU' },
    ],
    'OATS'
  );
  assert.deepEqual(rows.map((r) => r.val), [10, 9]);
});

test('registry: a failing free-tier provider is not re-called on every quote request (negative cache); Sync clears it', async () => {
  const { ProviderRegistry } = await import('./registry.ts');
  const { instrumentRepository } = await import('../services/instrumentRegistry.ts');
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (url: unknown) => {
    if (String(url).includes('api.twelvedata.com')) calls += 1;
    return new Response(JSON.stringify({ code: 429, status: 'error', message: 'run out of API credits for the current minute' }), { status: 429 });
  }) as typeof fetch;
  try {
    await withEnv({ TWELVEDATA_API_KEY: 'k', FMP_API_KEY: undefined, COMMODITIES_API_KEY: undefined, YAHOO_ENABLED: 'false' }, async () => {
      const registry = new ProviderRegistry();
      const inst = await instrumentRepository.findBySymbol('GC');
      assert.ok(inst?.providerMappings?.twelveDataSymbol);
      const first = await registry.getQuoteForInstrument(inst);
      assert.equal(first.price, null);
      assert.equal(calls, 1);
      await registry.getQuoteForInstrument(inst);
      await registry.getQuoteForInstrument(inst);
      assert.equal(calls, 1, 'cooldown prevents burning the 8 credits/min free quota');
    });
  } finally {
    globalThis.fetch = realFetch;
  }
});

// Recorded-shape fixtures (Twelve Data error bodies per docs; test-only values).
const TD_PLAN_ERROR_BODY = { code: 403, status: 'error', message: 'This symbol is available starting with the Grow or Venture plan. Consider upgrading now at https://twelvedata.com/pricing' };
const TD_CREDIT_ERROR_BODY = { code: 429, status: 'error', message: 'You have run out of API credits for the current minute. 34 API credits were used, with the current limit being 8.' };

test('Twelve Data basic plan: only XAU/USD + FX are requested; futures tickers spend no credit', async () => {
  assert.ok(isTwelveDataFreeSymbol('XAU/USD') && isTwelveDataFreeSymbol('USD/VND'));
  assert.ok(!isTwelveDataFreeSymbol('CL') && !isTwelveDataFreeSymbol('XAG/USD') && !isTwelveDataFreeSymbol('ZC'));
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined }, async () => {
    const urls: string[] = [];
    const mockFetch: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ status: 'ok', values: [{ datetime: '2026-08-03', open: '10', high: '12', low: '9', close: '11' }] }), { status: 200 });
    };
    const adapter = new TwelveDataAdapter(mockFetch);
    const cl = await adapter.getCandles('CL', 'D1');
    assert.equal(cl.status, 'UNAVAILABLE');
    assert.match(cl.reason ?? '', /basic/);
    assert.equal(urls.length, 0);
    const gc = await adapter.getCandles('GC', 'D1');
    assert.equal(gc.candles.length, 1);
    assert.equal(urls.length, 1);
  });
});

test('Twelve Data paid plan: futures symbols are requested; a plan error blocks that symbol (no repeat call, adapter not DEGRADED)', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: 'pro' }, async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify(TD_PLAN_ERROR_BODY), { status: 200 });
    };
    const adapter = new TwelveDataAdapter(mockFetch);
    const a = await adapter.getCandles('CL', 'D1');
    assert.equal(a.status, 'UNAVAILABLE');
    assert.match(a.reason ?? '', /Grow/);
    const b = await adapter.getCandles('CL', 'D1');
    assert.match(b.reason ?? '', /không hỗ trợ/);
    assert.equal(calls, 1);
    assert.equal((await adapter.getProviderStatus()).connectionState, 'CONNECTED');
  });
});

test('Twelve Data: credit-exhaustion error starts a cooldown instead of hammering the API; budget cap is enforced locally', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: 'pro', TWELVEDATA_CREDITS_PER_MINUTE: '2' }, async () => {
    let calls = 0;
    const adapter = new TwelveDataAdapter(async () => {
      calls += 1;
      return new Response(JSON.stringify({ status: 'ok', values: [{ datetime: '2026-08-03', open: '10', high: '12', low: '9', close: '11' }] }), { status: 200 });
    });
    await adapter.getCandles('CL', 'D1');
    await adapter.getCandles('NG', 'D1');
    const third = await adapter.getCandles('ZC', 'D1');
    assert.equal(calls, 2);
    assert.match(third.reason ?? '', /credit/);
  });
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: 'pro', TWELVEDATA_CREDITS_PER_MINUTE: undefined }, async () => {
    let calls = 0;
    const adapter = new TwelveDataAdapter(async () => {
      calls += 1;
      return new Response(JSON.stringify(TD_CREDIT_ERROR_BODY), { status: 200 });
    });
    await adapter.getCandles('CL', 'D1');
    await adapter.getCandles('NG', 'D1');
    assert.equal(calls, 1, 'cooldown after the credit error');
  });
});

test('sync: Alpha Vantage / EIA / Twelve Data targets come from ALL instruments (CL/BRN/NG are not MXV-listed); EIA URLs are bounded', async () => {
  await withEnv(
    { TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined, ALPHAVANTAGE_API_KEY: 'k', EIA_API_KEY: 'k', FMP_API_KEY: undefined, USDA_API_KEY: undefined, FRED_API_KEY: undefined },
    async () => {
      const urls: string[] = [];
      const fetchFn: typeof fetch = async (url) => {
        const u = String(url);
        urls.push(u);
        if (u.includes('alphavantage')) return new Response(JSON.stringify({ unit: 'dollars', data: [{ date: '2026-08-03', value: '70.5' }] }), { status: 200 });
        if (u.includes('api.eia.gov')) return new Response(JSON.stringify({ response: { data: [{ period: '2026-08-03', value: '70.5' }, { period: '2026-07-31', value: '70.1' }] } }), { status: 200 });
        return new Response(JSON.stringify({ status: 'ok', values: [{ datetime: '2026-08-03', open: '10', high: '12', low: '9', close: '11' }] }), { status: 200 });
      };
      const { UsdaQuickStatsAdapter, FredMacroAdapter, ConfigurableRestFeedAdapter } = await import('./externalAdapters.ts');
      const rest = new ConfigurableRestFeedAdapter({ providerId: 'MXV_OFFICIAL', providerName: 'x', urlEnv: 'X_URL', keyEnv: 'X_KEY', exchanges: [], unconfiguredMessage: 'x' });
      const out = await syncConfiguredProviders({
        twelveData: new TwelveDataAdapter(fetchFn),
        fmp: new FmpCommoditiesAdapter(fetchFn),
        alphaVantage: new AlphaVantageAdapter(fetchFn),
        eia: new EiaEnergyAdapter(fetchFn),
        usda: new UsdaQuickStatsAdapter(fetchFn),
        fred: new FredMacroAdapter(fetchFn),
        mxvRest: rest,
        thirdPartyRest: rest,
      });
      const by = (id: string) => out.outcomes.find((o) => o.providerId === id);
      assert.deepEqual(by('ALPHA_VANTAGE')?.symbolsUpdated.sort(), ['BRN', 'CL', 'NG']);
      assert.equal(urls.filter((u) => u.includes('alphavantage')).length, 3, 'at most 3 Alpha Vantage calls per sync');
      assert.deepEqual(by('EIA_ENERGY')?.symbolsUpdated.sort(), ['BRN', 'CL', 'NG']);
      const eiaUrls = urls.filter((u) => u.includes('api.eia.gov'));
      assert.ok(eiaUrls.length >= 5 && eiaUrls.every((u) => /[&?]start=\d{4}-\d{2}-\d{2}/.test(u) && /length=\d+/.test(u)));
      assert.ok(eiaUrls.some((u) => u.includes('RNGWHHD')) && !eiaUrls.some((u) => u.includes('RNGC1')));
      assert.deepEqual(by('TWELVE_DATA')?.symbolsUpdated, ['GC']);
      const tdUrls = urls.filter((u) => u.includes('twelvedata'));
      assert.equal(tdUrls.length, 1, 'basic plan: only XAU/USD is requested');
      assert.equal(by('FRED_MACRO')?.status === 'UNCONFIGURED', false, 'no FRED key: public CSV is used by default');
    }
  );
});
