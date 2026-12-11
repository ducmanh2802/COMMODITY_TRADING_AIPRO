import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLazyRefresher, keepAlive } from './handler.ts';

test('lazy refresher: single-flight yahoo refresh, then skipped inside the interval', async () => {
  let runs = 0;
  const r = createLazyRefresher({
    runYahoo: async () => {
      runs++;
      await new Promise((res) => setTimeout(res, 20));
    },
    syncMacro: null,
    waitMs: 1000,
    yahooEveryMs: 60_000,
  });
  await Promise.all([r.ensureFresh(1_000_000), r.ensureFresh(1_000_000), r.ensureFresh(1_000_000)]);
  assert.equal(runs, 1);
  await r.ensureFresh(Date.now() + 1000);
  assert.equal(runs, 1, 'within interval: no new run');
  await r.ensureFresh(Date.now() + 61_000);
  assert.equal(runs, 2, 'after interval: refresh again');
});

test('lazy refresher: request waits at most waitMs for a slow refresh', async () => {
  const r = createLazyRefresher({
    runYahoo: () => new Promise((res) => setTimeout(res, 500)),
    syncMacro: null,
    waitMs: 30,
  });
  const t0 = Date.now();
  await r.ensureFresh();
  assert.ok(Date.now() - t0 < 300, 'returned before the refresh finished');
  assert.equal(r.state().refreshing, true);
});

test('lazy refresher: failure is retried after ~1 min, not on every request', async () => {
  let runs = 0;
  const r = createLazyRefresher({
    runYahoo: async () => {
      runs++;
      throw new Error('boom');
    },
    syncMacro: null,
    waitMs: 1000,
    yahooEveryMs: 15 * 60_000,
    log: () => undefined,
  });
  await r.ensureFresh();
  await r.ensureFresh();
  assert.equal(runs, 1);
  await r.ensureFresh(Date.now() + 61_000);
  assert.equal(runs, 2);
});

test('lazy refresher: macro sync is fire-and-forget and rate limited', async () => {
  let macro = 0;
  const r = createLazyRefresher({
    runYahoo: null,
    syncMacro: () => new Promise(() => void macro++),
    macroEveryMs: 1000,
  });
  await r.ensureFresh(10_000);
  await r.ensureFresh(10_500);
  assert.equal(macro, 1);
  await r.ensureFresh(11_100);
  assert.equal(macro, 2);
});

test('keepAlive hands the seed promise to the platform waitUntil, and is a safe no-op without it', () => {
  const got: Promise<unknown>[] = [];
  const key = Symbol.for('@vercel/request-context');
  const p = Promise.resolve();
  assert.equal(keepAlive(p, {}), false);
  assert.equal(keepAlive(p, { [key]: { get: () => ({ waitUntil: (x: Promise<unknown>) => got.push(x) }) } }), true);
  assert.deepEqual(got, [p]);
  assert.equal(keepAlive(p, { [key]: { get: () => { throw new Error('boom'); } } }), false);
});
