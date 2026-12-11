import assert from 'node:assert/strict';
import test from 'node:test';
import type { InstrumentDefinition } from '../../src/shared/types/instrument.ts';
import type { MarketQuote } from '../../src/shared/types/market.ts';
import { InMemoryCandleRepository } from '../storage/candleRepository.ts';
import { INITIAL_INSTRUMENTS } from '../services/instrumentRegistry.ts';
import { registerBackupRoutes } from './backup.ts';
import { registerMxvEstimateRoutes } from './mxvEstimate.ts';
import { registerSessionRoutes } from './sessionRoutes.ts';
import { registerStatusRoutes } from './status.ts';
import { ADMIN_HEADERS, fakeAdmin, startRouteApp } from './routeTestKit.ts';

const byId = (id: string) => INITIAL_INSTRUMENTS.find((i) => i.id === id) as InstrumentDefinition;

test('backup: admin guard first (401/403), 409 BACKUP_DISABLED without GCS_BACKUP_BUCKET', async () => {
  const saved = process.env.GCS_BACKUP_BUCKET;
  delete process.env.GCS_BACKUP_BUCKET;
  const s = await startRouteApp((app) => registerBackupRoutes(app, { requireAdmin: fakeAdmin }));
  try {
    assert.equal((await fetch(`${s.base}/api/admin/backup`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${s.base}/api/admin/backup`, { method: 'POST', headers: { authorization: 'Bearer nope' } })).status, 403);
    const r = await fetch(`${s.base}/api/admin/backup`, { method: 'POST', headers: ADMIN_HEADERS });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).error, 'BACKUP_DISABLED');
    assert.equal((await fetch(`${s.base}/api/admin/backup`)).status, 404, 'GET is not routed');
  } finally {
    await s.close();
    if (saved !== undefined) process.env.GCS_BACKUP_BUCKET = saved;
  }
});

test('status: public shape, 15 s cache, live historySeed, freshness failure tolerated, /errors is admin-only', async () => {
  let t = 1_000_000;
  let providerCalls = 0;
  let seed: { status: string; pending: string[]; seeded: string[]; failed: string[] } | null = null;
  const s = await startRouteApp((app) =>
    registerStatusRoutes(app, {
      requireAdmin: fakeAdmin,
      now: () => t,
      dbPaths: [],
      schedulerStatus: () => ({ enabled: true, jobs: [{ id: 'j1', lastRunAt: 'a', lastSuccessAt: 'b', lastError: null, nextRunAt: 'c' }] }),
      providerSummary: async () => {
        providerCalls++;
        return { yahoo: 'OK' };
      },
      freshness: async () => {
        throw new Error('freshness down');
      },
      historySeed: () => seed,
    }),
  );
  try {
    const r1 = await fetch(`${s.base}/api/status`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('cache-control'), 'public, max-age=15');
    const b = await r1.json();
    assert.equal(b.status, 'OK');
    assert.deepEqual(b.scheduler, { enabled: true, jobs: [{ id: 'j1', lastRun: 'a', lastOk: 'b', lastError: null, nextRun: 'c' }] });
    assert.deepEqual(b.providers, { yahoo: 'OK' });
    assert.deepEqual(b.freshness, []);
    assert.deepEqual(b.db, []);
    assert.equal(b.historySeed, undefined);
    assert.equal(typeof b.errors.last1h, 'number');

    await fetch(`${s.base}/api/status`);
    assert.equal(providerCalls, 1, 'cached within 15 s');
    t += 15_000;
    await fetch(`${s.base}/api/status`);
    assert.equal(providerCalls, 2, 'refreshed after ttl');

    seed = { status: 'seeding', pending: ['ZC'], seeded: [], failed: [] };
    const r2 = await fetch(`${s.base}/api/status`);
    assert.equal(r2.headers.get('cache-control'), 'no-store');
    assert.equal((await r2.json()).historySeed.seeding, true);

    assert.equal((await fetch(`${s.base}/api/status/errors`)).status, 401);
    assert.equal((await fetch(`${s.base}/api/status/errors`, { headers: { authorization: 'Bearer x' } })).status, 403);
    const e = await fetch(`${s.base}/api/status/errors`, { headers: ADMIN_HEADERS });
    assert.equal(e.status, 200);
    const eb = await e.json();
    assert.ok(Array.isArray(eb.recent) && typeof eb.countsByRoute === 'object');
  } finally {
    await s.close();
  }
});

test('status: provider summary failure degrades to {error:"unavailable"} (no leak)', async () => {
  const s = await startRouteApp((app) =>
    registerStatusRoutes(app, {
      requireAdmin: fakeAdmin,
      dbPaths: [],
      providerSummary: async () => {
        throw new Error('SECRET-UPSTREAM-DETAIL');
      },
    }),
  );
  try {
    const res = await fetch(`${s.base}/api/status`);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.ok(!text.includes('SECRET-UPSTREAM-DETAIL'));
    assert.deepEqual(JSON.parse(text).providers, { error: 'unavailable' });
  } finally {
    await s.close();
  }
});

test('sessions: 400 on bad symbol/count, 404 unknown, UNAVAILABLE with no candles, 500 generic on throw', async () => {
  const zc = byId('CBOT:ZC');
  const now = () => Date.parse('2026-11-18T12:00:00Z');
  const s = await startRouteApp((app) =>
    registerSessionRoutes(app, {
      findInstrument: async (id) => (id === 'CBOT:ZC' ? zc : null),
      candles: new InMemoryCandleRepository(),
      now,
    }),
  );
  try {
    assert.equal((await fetch(`${s.base}/api/market/sessions/bad%20sym`)).status, 400);
    for (const c of ['0', '61', 'x', '1.5']) {
      const r = await fetch(`${s.base}/api/market/sessions/CBOT:ZC?count=${c}`);
      assert.equal(r.status, 400, `count=${c}`);
      assert.equal((await r.json()).error, 'VALIDATION_ERROR');
    }
    const nf = await fetch(`${s.base}/api/market/sessions/NOPE`);
    assert.equal(nf.status, 404);
    assert.equal((await nf.json()).error, 'INSTRUMENT_NOT_FOUND');

    const ok = await fetch(`${s.base}/api/market/sessions/CBOT:ZC?count=5`);
    assert.equal(ok.status, 200);
    const b = await ok.json();
    assert.equal(b.status, 'UNAVAILABLE');
    assert.equal(b.instrumentId, 'CBOT:ZC');
    assert.equal(b.requestedCount, 5);
    assert.equal(b.count, 0);
    assert.deepEqual(b.sessions, []);
    assert.match(b.reason, /DATA_UNAVAILABLE/);
    assert.equal(b.retrievedAt, '2026-11-18T12:00:00.000Z');
    assert.equal((await (await fetch(`${s.base}/api/market/sessions/CBOT:ZC`)).json()).requestedCount, 20, 'default count');
  } finally {
    await s.close();
  }
  const s2 = await startRouteApp((app) =>
    registerSessionRoutes(app, {
      findInstrument: async () => {
        throw new Error('SECRET-UPSTREAM-DETAIL');
      },
      candles: new InMemoryCandleRepository(),
    }),
  );
  try {
    const r = await fetch(`${s2.base}/api/market/sessions/CBOT:ZC`);
    assert.equal(r.status, 500);
    assert.ok(!(await r.text()).includes('SECRET-UPSTREAM-DETAIL'));
  } finally {
    await s2.close();
  }
});

function quote(inst: InstrumentDefinition, price: number): MarketQuote {
  return {
    symbol: inst.exchangeSymbol,
    exchange: inst.exchange,
    contractMonth: null,
    price,
    bid: null,
    ask: null,
    volume: null,
    openInterest: null,
    currency: inst.specification.tradingCurrency,
    unit: inst.specification.quotationUnit,
    source: 'TEST',
    timestamp: '2026-11-18T14:00:00.000Z',
    retrievedAt: '2026-11-18T14:00:00.000Z',
    status: 'DELAYED',
  };
}

test('mxv estimate: list, single, manual usdVnd, validation 400, 404, 422 unverified mapping, generic 500', async () => {
  let fxCalls = 0;
  const providers = {
    getQuoteForInstrument: async (i: InstrumentDefinition) => quote(i, 450.25),
    getUsdVndRate: async () => {
      fxCalls++;
      return { status: 'CURRENT' as const, rate: 25650, timestamp: '2026-11-18T10:00:00.000Z', source: 'TEST_FX' };
    },
  };
  const s = await startRouteApp((app) =>
    registerMxvEstimateRoutes(app, { providers, now: () => new Date('2026-11-18T15:00:00Z') }),
  );
  try {
    const list = await fetch(`${s.base}/api/mxv/estimate`);
    assert.equal(list.status, 200);
    const lb = await list.json();
    assert.equal(lb.count, lb.items.length);
    assert.ok(lb.items.some((i: { mxvSymbol: string; eligible: boolean }) => i.mxvSymbol === 'ZCE' && i.eligible));
    const tru = lb.items.find((i: { mxvSymbol: string }) => i.mxvSymbol === 'TRU');
    assert.equal(tru.eligible, false);
    assert.equal(tru.estimate, null);

    const one = await fetch(`${s.base}/api/mxv/estimate/zce`);
    assert.equal(one.status, 200);
    const ob = await one.json();
    assert.equal(ob.mxvSymbol, 'ZCE');
    assert.equal(ob.refused, false);
    assert.equal(ob.notionalVnd, 577_445_625);

    const before = fxCalls;
    const manual = await (await fetch(`${s.base}/api/mxv/estimate/ZCE?usdVnd=26000&usdVndAsOf=2026-11-18`)).json();
    assert.equal(fxCalls, before, 'manual rate skips the FX provider');
    assert.equal(manual.status, 'USER_PROVIDED');
    assert.equal(manual.notionalVnd, 22512.5 * 26000);

    for (const q of ['usdVnd=5', 'usdVnd=999999', 'usdVnd=abc', 'usdVndAsOf=garbage']) {
      assert.equal((await fetch(`${s.base}/api/mxv/estimate/ZCE?${q}`)).status, 400, q);
    }
    assert.equal((await fetch(`${s.base}/api/mxv/estimate?usdVnd=1`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/mxv/estimate/Z-C`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/mxv/estimate/TOOLONGSYM`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/mxv/estimate/ZZZ`)).status, 404);
    const refused = await fetch(`${s.base}/api/mxv/estimate/TRU`);
    assert.equal(refused.status, 422);
    assert.equal((await refused.json()).error, 'ESTIMATE_REFUSED');
  } finally {
    await s.close();
  }
  const s2 = await startRouteApp((app) =>
    registerMxvEstimateRoutes(app, {
      providers: {
        getQuoteForInstrument: async () => {
          throw new Error('SECRET-UPSTREAM-DETAIL');
        },
        getUsdVndRate: providers.getUsdVndRate,
      },
    }),
  );
  try {
    const r = await fetch(`${s2.base}/api/mxv/estimate/ZCE`);
    assert.equal(r.status, 500);
    assert.ok(!(await r.text()).includes('SECRET-UPSTREAM-DETAIL'));
  } finally {
    await s2.close();
  }
});
