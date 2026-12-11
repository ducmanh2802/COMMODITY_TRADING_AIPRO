/** Gap-filling route tests for contest / notifyChannels / dataRoutes (happy paths live in the service + dataApi tests). */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { InstrumentDefinition } from '../../src/shared/types/instrument.ts';
import { ChannelStore } from '../services/notify/channelStore.ts';
import type { Channels } from '../services/notify/channels.ts';
import { ContestStore } from '../services/contest/store.ts';
import { InMemoryCandleRepository } from '../storage/candleRepository.ts';
import { INITIAL_INSTRUMENTS } from '../services/instrumentRegistry.ts';
import { registerContestRoutes } from './contest.ts';
import { registerDataRoutes } from './dataRoutes.ts';
import { registerChannelRoutes } from './notifyChannels.ts';
import { ADMIN_HEADERS, fakeAdmin, startRouteApp } from './routeTestKit.ts';

const post = (base: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('contest routes: AUTH_UNAVAILABLE 503, bad close id 404, strict join 400, engine failure -> generic 500', async () => {
  const deps = { getQuote: async () => null, getSpec: () => null, getFx: async () => null };
  const noVerifier = await startRouteApp((app) => registerContestRoutes(app, { deps, store: new ContestStore(':memory:'), verifier: null }));
  try {
    const r = await post(noVerifier.base, '/api/contest/join', {}, { authorization: 'Bearer abc' });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error, 'AUTH_UNAVAILABLE');
    assert.equal((await post(noVerifier.base, '/api/contest/join', {})).status, 401, 'missing token checked before verifier config');
  } finally {
    await noVerifier.close();
  }

  const auth = { authorization: 'Bearer good' };
  const verifier = async (t: string) => (t === 'good' ? { uid: 'u1' } : null);
  const s = await startRouteApp((app) => registerContestRoutes(app, { deps, store: new ContestStore(':memory:'), verifier }));
  try {
    assert.equal((await post(s.base, '/api/contest/positions/not-a-uuid/close', {}, auth)).status, 404);
    assert.equal((await post(s.base, '/api/contest/join', { displayName: 'x'.repeat(61) }, auth)).status, 400);
    assert.equal((await post(s.base, '/api/contest/join', { unknown: 1 }, auth)).status, 400, 'strict schema');
    assert.equal((await post(s.base, '/api/contest/orders', { instrumentId: 'bad id!', side: 'LONG', contracts: 1 }, auth)).status, 400);
    assert.equal((await post(s.base, '/api/contest/orders', { instrumentId: 'CBOT:ZC', side: 'LONG', contracts: 1.5 }, auth)).status, 400);
    assert.equal((await post(s.base, '/api/contest/orders', { instrumentId: 'CBOT:ZC', side: 'LONG', contracts: 1, stop: -1 }, auth)).status, 400);
    const lb = await fetch(`${s.base}/api/contest/leaderboard?season=2026-11`);
    assert.equal(lb.status, 200);
    assert.deepEqual((await lb.json()).rows, []);
  } finally {
    await s.close();
  }

  // Verifier throwing is treated as an invalid token, never a 500.
  const throwing = await startRouteApp((app) =>
    registerContestRoutes(app, {
      deps,
      store: new ContestStore(':memory:'),
      verifier: async () => {
        throw new Error('SECRET-UPSTREAM-DETAIL');
      },
    }),
  );
  try {
    const r = await fetch(`${throwing.base}/api/contest/me`, { headers: auth });
    assert.equal(r.status, 401);
    assert.ok(!(await r.text()).includes('SECRET-UPSTREAM-DETAIL'));
  } finally {
    await throwing.close();
  }

  // Non-ContestError failure inside the engine -> next(err) -> generic 500.
  const broken = await startRouteApp((app) =>
    registerContestRoutes(app, {
      deps: { ...deps, now: () => 0 },
      store: {
        get db() {
          throw new Error('SECRET-UPSTREAM-DETAIL');
        },
      } as unknown as ContestStore,
      verifier,
    }),
  );
  try {
    const r = await fetch(`${broken.base}/api/contest/leaderboard`);
    assert.equal(r.status, 500);
    assert.ok(!(await r.text()).includes('SECRET-UPSTREAM-DETAIL'));
  } finally {
    await broken.close();
  }
});

const PUSH = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
const fakeChannels = (): Channels => ({
  store: new ChannelStore(':memory:'),
  vapidPublicKey: 'PUBKEY',
  push: { send: async () => 'ok' },
  email: { send: async () => true },
  baseUrl: 'https://app.example',
});

test('notify channels: push key, zones/trend validation 400, unsubscribe validation, email html pages', async () => {
  const ch = fakeChannels();
  const s = await startRouteApp((app) => registerChannelRoutes(app, { channels: ch, env: {} }));
  try {
    assert.deepEqual(await (await fetch(`${s.base}/api/notify/push/key`)).json(), { publicKey: 'PUBKEY' });
    assert.equal((await post(s.base, '/api/notify/push/subscribe', { subscription: PUSH, zones: 'nope' })).status, 400);
    assert.equal((await post(s.base, '/api/notify/push/subscribe', { subscription: PUSH, zones: [{ instrumentId: 'bad sym!', zone: {} }] })).status, 400);
    assert.equal((await post(s.base, '/api/notify/push/subscribe', { subscription: PUSH, trendAlerts: true, trendSymbols: ['bad sym!'] })).status, 400);
    const ok = await post(s.base, '/api/notify/push/subscribe', { subscription: PUSH, trendAlerts: true, trendSymbols: ['ZC=F'], lang: 'en' });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true, synced: 0, trendAlerts: true });
    assert.equal((await post(s.base, '/api/notify/push/unsubscribe', {})).status, 400);
    assert.equal((await post(s.base, '/api/notify/push/unsubscribe', { endpoint: 'x'.repeat(601) })).status, 400);
    assert.equal((await post(s.base, '/api/notify/push/unsubscribe', { endpoint: PUSH.endpoint })).status, 200);

    assert.deepEqual(await (await fetch(`${s.base}/api/notify/email/status`)).json(), { configured: true });
    assert.equal((await post(s.base, '/api/notify/email/subscribe', { email: 'a@example.com', zones: [{ instrumentId: '!!' }] })).status, 400);
    // Same answer for a fresh and a repeated address (no enumeration).
    const a = await post(s.base, '/api/notify/email/subscribe', { email: 'A@Example.com' });
    const b = await post(s.base, '/api/notify/email/subscribe', { email: 'a@example.com' });
    assert.equal(a.status, 200);
    assert.deepEqual(await a.json(), await b.json());

    for (const path of ['confirm', 'unsubscribe']) {
      const g = await fetch(`${s.base}/api/notify/email/${path}?token=not-a-token`);
      assert.equal(g.status, 400, `GET ${path}`);
      assert.match(g.headers.get('content-type') ?? '', /html/);
      const p = await fetch(`${s.base}/api/notify/email/${path}?token=${'0'.repeat(48)}`, { method: 'POST' });
      assert.equal(p.status, 400, `POST ${path} unknown token`);
    }
    const form = await fetch(`${s.base}/api/notify/email/confirm?token=${'a'.repeat(48)}`);
    assert.equal(form.status, 200);
    assert.match(await form.text(), /<form method="post"/, 'GET only renders a button; no state change');
  } finally {
    await s.close();
  }
});

test('notify channels: unconfigured -> 503 PUSH_DISABLED/EMAIL_DISABLED, email status false', async () => {
  const s = await startRouteApp((app) => registerChannelRoutes(app, { channels: null, env: {} }));
  try {
    const k = await fetch(`${s.base}/api/notify/push/key`);
    assert.equal(k.status, 503);
    assert.equal((await k.json()).error, 'PUSH_DISABLED');
    assert.equal((await post(s.base, '/api/notify/push/subscribe', {})).status, 503);
    assert.equal((await post(s.base, '/api/notify/email/subscribe', { email: 'a@example.com' })).status, 503);
    assert.deepEqual(await (await fetch(`${s.base}/api/notify/email/status`)).json(), { configured: false });
  } finally {
    await s.close();
  }
});

test('data routes: admin guard on import/delete, validation 400s, 404s, no network for contract-candles', async () => {
  const zc = INITIAL_INSTRUMENTS.find((i) => i.id === 'CBOT:ZC') as InstrumentDefinition;
  const candles = new InMemoryCandleRepository();
  let fetched = 0; // stays 0: contract-candles validation fails before any fetch
  const s = await startRouteApp((app) =>
    registerDataRoutes(app, {
      candles,
      requireAdmin: fakeAdmin,
      findInstrument: async (id) => (id === 'ZC' || id === zc.id ? zc : null),
      contractFetch: (async () => {
        fetched++;
        throw new Error('network blocked in test');
      }) as typeof fetch,
    }),
  );
  try {
    assert.equal((await post(s.base, '/api/data/import', {})).status, 401);
    assert.equal((await post(s.base, '/api/data/import', {}, { authorization: 'Bearer no' })).status, 403);
    const bad = await post(s.base, '/api/data/import', { instrumentId: 'ZC', unexpected: true }, ADMIN_HEADERS);
    assert.equal(bad.status, 400);
    const bb = await bad.json();
    assert.equal(bb.error, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(bb.details) && bb.details.length > 0);

    const id = '11111111-1111-4111-8111-111111111111';
    assert.equal((await fetch(`${s.base}/api/data/datasets/${id}`, { method: 'DELETE' })).status, 401);
    assert.equal((await fetch(`${s.base}/api/data/datasets/not-a-uuid`, { method: 'DELETE', headers: ADMIN_HEADERS })).status, 400);
    const del = await fetch(`${s.base}/api/data/datasets/${id}`, { method: 'DELETE', headers: ADMIN_HEADERS });
    assert.equal(del.status, 404);
    assert.equal((await del.json()).error, 'DATASET_NOT_FOUND');

    assert.equal((await fetch(`${s.base}/api/data/datasets?instrumentId=bad%20id`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/data/datasets?instrumentId=NOPE`)).status, 404);

    const q = 'instrumentId=ZC&contractCode=zch25&timeframe=D1';
    assert.equal((await fetch(`${s.base}/api/market/candles?${q}&from=2025-02-01&to=2025-01-01`)).status, 400, 'from > to');
    assert.equal((await fetch(`${s.base}/api/market/candles?${q}&from=garbage`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/market/candles?${q}&limit=0`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/market/candles?instrumentId=ZC&contractCode=X&timeframe=D9`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/market/candles?instrumentId=NOPE&contractCode=X&timeframe=D1`)).status, 404);
    const empty = await (await fetch(`${s.base}/api/market/candles?${q}`)).json();
    assert.equal(empty.status, 'UNAVAILABLE');
    assert.equal(empty.contractCode, 'ZCH25', 'contract code upper-cased');
    assert.deepEqual(empty.candles, []);

    assert.equal((await fetch(`${s.base}/api/market/contract-candles?instrumentId=ZC&contractMonth=2025-3`)).status, 400);
    assert.equal((await fetch(`${s.base}/api/market/contract-candles?instrumentId=NOPE&contractMonth=2025-03`)).status, 404);
    assert.equal(fetched, 0);
  } finally {
    await s.close();
  }
});
