// D2: Twelve Data daily-quota handling. Fake fetch + fake clock only; no network, no real keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TwelveDataAdapter, nextUtcMidnightMs, syncConfiguredProviders } from './externalAdapters.ts';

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

const OK = { status: 'ok', values: [{ datetime: '2026-08-03', open: '10', high: '12', low: '9', close: '11' }] };
const DAILY_ERR = { code: 429, status: 'error', message: 'You have run out of API credits for the day. 1481 API credits were used, with the current limit being 800.' };
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

test('daily quota error: exhausted until next UTC midnight, no request meanwhile, resumes after', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined, TWELVEDATA_DAILY_CREDITS: undefined }, async () => {
    let now = Date.UTC(2026, 11, 9, 15, 58);
    let calls = 0;
    let body: unknown = DAILY_ERR;
    const a = new TwelveDataAdapter(async () => (calls++, json(body)), () => now);
    const first = await a.getCandles('GC', 'D1');
    assert.equal(first.candles.length, 0);
    assert.equal(calls, 1);
    assert.equal(a.exhaustedInfo()?.untilMs, Date.UTC(2026, 11, 10));
    assert.match(a.exhaustedInfo()?.message ?? '', /07:00 giờ VN/);
    now += 90 * 60_000; // 17:28 UTC, minute cooldown long gone
    const again = await a.getCandles('GC', 'D1');
    assert.equal(calls, 1, 'no credit burned while exhausted');
    assert.match(again.reason ?? '', /07:00 giờ VN/);
    assert.equal(await a.fetchUsdVndRate(), null);
    assert.equal(calls, 1);
    now = Date.UTC(2026, 11, 10, 0, 0, 1);
    body = OK;
    const resumed = await a.getCandles('GC', 'D1');
    assert.equal(resumed.candles.length, 1);
    assert.equal(calls, 2);
    assert.equal(a.exhaustedInfo(), null);
  });
});

test('per-minute credit error is only a short cooldown, not a day-long block', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined }, async () => {
    const a = new TwelveDataAdapter(async () => json({ code: 429, status: 'error', message: 'run out of API credits for the current minute' }));
    await a.getCandles('GC', 'D1');
    assert.equal(a.exhaustedInfo(), null);
  });
});

test('"Quota API is not available" is informational: no plan block, no lastError, no exhaustion', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined }, async () => {
    let calls = 0;
    const a = new TwelveDataAdapter(async () => (calls++, json({ code: 400, status: 'error', message: 'Quota API is not available' })));
    await a.getCandles('GC', 'D1');
    assert.equal(a.exhaustedInfo(), null);
    assert.equal((await a.getProviderStatus()).connectionState, 'CONNECTED');
    await a.getCandles('GC', 'D1');
    assert.equal(calls, 2, 'symbol is not blocked by that message');
  });
});

test('daily budget guard: stops at 90% of TWELVEDATA_DAILY_CREDITS, resets on the next UTC day', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: 'pro', TWELVEDATA_CREDITS_PER_MINUTE: '1000', TWELVEDATA_DAILY_CREDITS: '10' }, async () => {
    let now = Date.UTC(2026, 11, 9, 1, 0);
    let calls = 0;
    const a = new TwelveDataAdapter(async () => (calls++, json(OK)), () => now);
    for (let i = 0; i < 12; i++) await a.getCandles('GC', 'D1');
    assert.equal(calls, 9, 'floor(10*0.9)=9 credits per UTC day');
    assert.ok(a.exhaustedInfo());
    now = nextUtcMidnightMs(now) + 1000;
    await a.getCandles('GC', 'D1');
    assert.equal(calls, 10);
    assert.equal(a.creditsUsedToday(), 1);
  });
});

test('basic plan sync: exactly 1 request (XAU/USD only); quota error aborts the rest and flags the outcome', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined, ALPHAVANTAGE_API_KEY: undefined, EIA_API_KEY: undefined, FMP_API_KEY: undefined, USDA_API_KEY: undefined }, async () => {
    const urls: string[] = [];
    const { FmpCommoditiesAdapter, AlphaVantageAdapter, EiaEnergyAdapter, UsdaQuickStatsAdapter, ConfigurableRestFeedAdapter } = await import('./externalAdapters.ts');
    let body: unknown = OK;
    const f: typeof fetch = async (u) => (urls.push(String(u)), json(body));
    const rest = new ConfigurableRestFeedAdapter({ providerId: 'MXV_OFFICIAL', providerName: 'x', urlEnv: 'X_URL', keyEnv: 'X_KEY', exchanges: [], unconfiguredMessage: 'x' });
    const td = new TwelveDataAdapter(f);
    const run = () =>
      syncConfiguredProviders({ only: ['TWELVE_DATA'], twelveData: td, fmp: new FmpCommoditiesAdapter(f), alphaVantage: new AlphaVantageAdapter(f), eia: new EiaEnergyAdapter(f), usda: new UsdaQuickStatsAdapter(f), mxvRest: rest, thirdPartyRest: rest });
    const ok = await run();
    assert.equal(urls.length, 1);
    assert.match(urls[0], /symbol=XAU%2FUSD/);
    assert.equal(ok.outcomes[0].quotaExhaustedUntil, undefined);
    body = DAILY_ERR;
    const bad = await run();
    assert.equal(urls.length, 2);
    assert.ok(bad.outcomes[0].quotaExhaustedUntil);
    assert.match(bad.outcomes[0].message, /07:00 giờ VN/);
    const skipped = await run(); // manual / auto sync while exhausted
    assert.equal(urls.length, 2, 'skipped without any request');
    assert.ok(skipped.outcomes[0].quotaExhaustedUntil);
  });
});

test('USD/VND rate and basic-plan quotes are cached (no credit per page view)', async () => {
  await withEnv({ TWELVEDATA_API_KEY: 'k', TWELVEDATA_PLAN: undefined }, async () => {
    let calls = 0;
    const a = new TwelveDataAdapter(async () => (calls++, json({ rate: 25000, timestamp: 1_780_000_000 })));
    await a.fetchUsdVndRate();
    await a.fetchUsdVndRate();
    assert.equal(calls, 1);
  });
});
