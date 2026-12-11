import assert from 'node:assert/strict';
import test from 'node:test';
import type { InstrumentDefinition } from '../../src/shared/types/instrument.ts';
import { INITIAL_INSTRUMENTS } from '../services/instrumentRegistry.ts';
import { registerBriefRoutes } from './brief.ts';
import { registerDriversRoutes } from './drivers.ts';
import { registerFuturesChainRoutes } from './futuresChain.ts';
import { registerFxRoutes } from './fx.ts';
import { registerMarketPulseRoutes } from './marketPulse.ts';
import { registerNewsRoutes } from './news.ts';
import { registerRadarRoutes } from './radar.ts';
import { registerWeatherRoutes } from './weather.ts';
import { startRouteApp } from './routeTestKit.ts';

const noInstrument = async () => null;
const boom = async (): Promise<never> => {
  throw new Error('SECRET-UPSTREAM-DETAIL at /some/path.ts:12');
};

async function assertGenericError(res: Response) {
  assert.equal(res.status, 500);
  const text = await res.text();
  assert.ok(!text.includes('SECRET-UPSTREAM-DETAIL'), 'error detail leaked');
  assert.ok(!/\bat .*\.ts:\d+/.test(text), 'stack leaked');
  assert.equal(JSON.parse(text).error, 'INTERNAL_ERROR');
}

test('brief + drivers: 400 on bad id, 404 unknown instrument, 500 generic on upstream throw', async () => {
  for (const [name, path, reg] of [
    ['brief', '/api/analysis/brief', registerBriefRoutes],
    ['drivers', '/api/drivers', registerDriversRoutes],
  ] as const) {
    const okDeps = { findInstrument: noInstrument } as never;
    const s = await startRouteApp((app) => reg(app, okDeps));
    try {
      assert.equal((await fetch(`${s.base}${path}/bad%20id!`)).status, 400, `${name} bad id`);
      assert.equal((await fetch(`${s.base}${path}/${'x'.repeat(25)}`)).status, 400, `${name} too long`);
      const nf = await fetch(`${s.base}${path}/NOPE`);
      assert.equal(nf.status, 404, `${name} unknown`);
      assert.ok(typeof (await nf.json()).error === 'string');
    } finally {
      await s.close();
    }
    const s2 = await startRouteApp((app) => reg(app, { findInstrument: boom } as never));
    try {
      await assertGenericError(await fetch(`${s2.base}${path}/CBOT:ZC`));
    } finally {
      await s2.close();
    }
  }
});

test('futures-chain: 400 on bad id/count, 404 unknown, UNAVAILABLE when Yahoo disabled, 500 generic on throw', async () => {
  const inst = INITIAL_INSTRUMENTS.find((i) => i.id === 'CBOT:ZC') as InstrumentDefinition;
  const instruments = { findBySymbol: async (s: string) => (s === 'ZC' ? inst : null) };
  const s = await startRouteApp((app) => registerFuturesChainRoutes(app, { instruments, yahoo: { enabled: () => false } }));
  try {
    assert.equal((await fetch(`${s.base}/api/futures-chain/bad%20id`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/futures-chain/ZC?count=1`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/futures-chain/ZC?count=13`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/futures-chain/ZC?count=abc`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/futures-chain/NOPE`)).status, 404);
    const r = await fetch(`${s.base}/api/futures-chain/ZC`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, 'UNAVAILABLE');
    assert.equal(body.instrumentId, 'CBOT:ZC');
    assert.match(body.reason, /YAHOO_ENABLED/);
  } finally {
    await s.close();
  }
  const s2 = await startRouteApp((app) =>
    registerFuturesChainRoutes(app, { instruments: { findBySymbol: boom }, yahoo: { enabled: () => false } }),
  );
  try {
    await assertGenericError(await fetch(`${s2.base}/api/futures-chain/ZC`));
  } finally {
    await s2.close();
  }
});

test('fx: wraps service rates, 500 generic when the service throws', async () => {
  const rates = [{ pair: 'USDVND', value: 25000 }];
  const s = await startRouteApp((app) => registerFxRoutes(app, { service: { getAllRates: async () => rates as never } }));
  try {
    const res = await fetch(`${s.base}/api/fx/rates`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.rates, rates);
    assert.ok(!Number.isNaN(Date.parse(body.retrievedAt)));
  } finally {
    await s.close();
  }
  const s2 = await startRouteApp((app) => registerFxRoutes(app, { service: { getAllRates: boom } }));
  try {
    await assertGenericError(await fetch(`${s2.base}/api/fx/rates`));
  } finally {
    await s2.close();
  }
});

test('news: passes instrument (truncated to 40) and numeric limit; ignores non-numeric limit; 500 generic on throw', async () => {
  const calls: Array<{ instrument?: string; limit?: number }> = [];
  const service = {
    getNews: async (o: { instrument?: string; limit?: number }) => {
      calls.push(o);
      return { retrievedAt: 'now', aiSummaries: false, items: [] };
    },
  };
  const s = await startRouteApp((app) => registerNewsRoutes(app, { service }));
  try {
    assert.equal((await fetch(`${s.base}/api/news?instrument=CBOT:ZC&limit=5`)).status, 200);
    assert.deepEqual(calls[0], { instrument: 'CBOT:ZC', limit: 5 });
    await fetch(`${s.base}/api/news?limit=abc&instrument=${'y'.repeat(100)}`);
    assert.equal(calls[1].limit, undefined);
    assert.equal(calls[1].instrument?.length, 40);
    await fetch(`${s.base}/api/news`);
    assert.deepEqual(calls[2], { instrument: undefined, limit: undefined });
  } finally {
    await s.close();
  }
  const s2 = await startRouteApp((app) => registerNewsRoutes(app, { service: { getNews: boom } }));
  try {
    await assertGenericError(await fetch(`${s2.base}/api/news`));
  } finally {
    await s2.close();
  }
});

test('weather: returns service payload; provider failure -> 200 UNAVAILABLE shape without detail; warm() never throws', async () => {
  const payload = { status: 'OK', retrievedAt: 'now', regions: [] };
  let reg!: { warm: () => Promise<void> };
  const s = await startRouteApp((app) => {
    reg = registerWeatherRoutes(app, { service: { getRegions: async () => payload as never } });
  });
  try {
    const res = await fetch(`${s.base}/api/weather/regions`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), payload);
    await reg.warm();
  } finally {
    await s.close();
  }
  let warm2!: { warm: () => Promise<void> };
  const s2 = await startRouteApp((app) => {
    warm2 = registerWeatherRoutes(app, { service: { getRegions: boom } });
  });
  try {
    const res = await fetch(`${s2.base}/api/weather/regions`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes('SECRET-UPSTREAM-DETAIL'));
    const body = JSON.parse(text);
    assert.equal(body.status, 'UNAVAILABLE');
    assert.deepEqual(body.regions, []);
    await assert.doesNotReject(warm2.warm());
  } finally {
    await s2.close();
  }
});

test('market-pulse + radar: SWR payload shape with empty universe; first-compute failure -> 500 generic', async () => {
  const now = () => new Date('2026-11-18T12:00:00Z');
  const fetchFred = async () => [];
  const emptyDeps = { listInstruments: async () => [], getHistory: async () => ({ d1: [] }), fetchFred, now } as never;
  const s = await startRouteApp((app) => {
    registerMarketPulseRoutes(app, emptyDeps);
    registerRadarRoutes(app, emptyDeps);
  });
  try {
    for (const path of ['/api/market-pulse', '/api/radar']) {
      const res = await fetch(`${s.base}${path}`);
      assert.equal(res.status, 200, path);
      const body = await res.json();
      assert.equal(body.stale, false, path);
      assert.equal(body.asOf, '2026-11-18T12:00:00.000Z', path);
    }
  } finally {
    await s.close();
  }
  const badDeps = { listInstruments: boom, getHistory: boom, fetchFred, now } as never;
  const s2 = await startRouteApp((app) => {
    registerMarketPulseRoutes(app, badDeps);
    registerRadarRoutes(app, badDeps);
  });
  try {
    // Radar has no per-source fallback: first-compute failure -> generic 500. Market pulse degrades (200, no throw).
    await assertGenericError(await fetch(`${s2.base}/api/radar`));
    const pulse = await fetch(`${s2.base}/api/market-pulse`);
    assert.equal(pulse.status, 200);
    assert.ok(!(await pulse.text()).includes('SECRET-UPSTREAM-DETAIL'));
  } finally {
    await s2.close();
  }
});
