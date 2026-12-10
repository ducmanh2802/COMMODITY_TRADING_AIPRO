import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AutoSyncService,
  buildAutoSyncTasks,
  isAutoSyncEnabled,
  parseIntervalOverrides,
  type AutoSyncRunResult,
  type AutoSyncTask,
  type AutoSyncTimers,
} from './autoSync.ts';

const MIN = 60_000;

/** Fake clock + manual timers: advance() fires due timers in order and lets promises settle. */
function fakeClock() {
  let now = 1_700_000_000_000;
  let seq = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  const timers: AutoSyncTimers = {
    setTimeout(fn, ms) {
      const id = ++seq;
      pending.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout(h) {
      pending.delete(h as number);
    },
  };
  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      const next = [...pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      pending.delete(next[0]);
      now = Math.max(now, next[1].at);
      next[1].fn();
      await flush();
    }
    now = end;
    await flush();
  }
  return { now: () => now, timers, advance, pendingCount: () => pending.size };
}

function task(over: Partial<AutoSyncTask> & { run: () => Promise<AutoSyncRunResult> }): AutoSyncTask {
  return { id: 'TWELVE_DATA', providerId: 'TWELVE_DATA', description: 't', intervalMs: 60 * MIN, maxRunsPerDay: 100, enabled: () => true, ...over };
}
const opts = (c: ReturnType<typeof fakeClock>) => ({ now: c.now, timers: c.timers, random: () => 0, startupDelayMs: 1000, log: () => undefined });

test('runs on its own interval and records status', async () => {
  const c = fakeClock();
  let calls = 0;
  const svc = new AutoSyncService([task({ run: async () => (calls++, { status: 'SUCCESS', message: 'ok' }) })], opts(c));
  svc.start();
  assert.ok(svc.status().tasks[0].nextAutoSyncAt);
  await c.advance(2000);
  assert.equal(calls, 1);
  assert.equal(svc.status().tasks[0].lastResult?.status, 'SUCCESS');
  await c.advance(59 * MIN);
  assert.equal(calls, 1);
  await c.advance(2 * MIN);
  assert.equal(calls, 2);
  svc.stop();
  assert.equal(c.pendingCount(), 0);
});

test('no overlap: runTask is ignored while a run is in flight', async () => {
  const c = fakeClock();
  let calls = 0;
  let release!: () => void;
  const svc = new AutoSyncService([task({ run: () => (calls++, new Promise<AutoSyncRunResult>((r) => (release = () => r({ status: 'SUCCESS' })))) })], opts(c));
  const first = svc.runTask('TWELVE_DATA');
  await svc.runTask('TWELVE_DATA');
  assert.equal(calls, 1);
  assert.equal(svc.status().tasks[0].running, true);
  release();
  await first;
  assert.equal(svc.status().tasks[0].running, false);
});

test('failure backs off exponentially and success resets it', async () => {
  const c = fakeClock();
  let fail = true;
  let calls = 0;
  const svc = new AutoSyncService(
    [task({ intervalMs: 1 * MIN, run: async () => (calls++, fail ? { status: 'FAILED', message: 'boom' } : { status: 'SUCCESS' }) })],
    { ...opts(c), backoffBaseMs: 5 * MIN, maxBackoffMs: 20 * MIN }
  );
  svc.start();
  await c.advance(2000); // fail #1 -> next in 5 min
  assert.equal(svc.status().tasks[0].consecutiveFailures, 1);
  assert.equal(svc.status().tasks[0].lastResult?.status, 'FAILED');
  await c.advance(4 * MIN);
  assert.equal(calls, 1);
  await c.advance(2 * MIN); // fail #2 -> next in 10 min
  assert.equal(calls, 2);
  await c.advance(8 * MIN);
  assert.equal(calls, 2);
  fail = false;
  await c.advance(1.5 * MIN);
  assert.equal(calls, 3);
  assert.equal(svc.status().tasks[0].consecutiveFailures, 0);
  svc.stop();
});

test('thrown error is recorded (sanitized), never escapes', async () => {
  const c = fakeClock();
  const svc = new AutoSyncService([task({ run: async () => { throw new Error('bad apikey=SECRET123 here'); } })], opts(c));
  await svc.runTask('TWELVE_DATA');
  const r = svc.status().tasks[0].lastResult;
  assert.equal(r?.status, 'FAILED');
  assert.ok(!r?.message?.includes('SECRET123'));
});

test('unconfigured task is skipped without calling run', async () => {
  const c = fakeClock();
  let calls = 0;
  const svc = new AutoSyncService([task({ enabled: () => false, run: async () => (calls++, { status: 'SUCCESS' }) })], opts(c));
  await svc.runTask('TWELVE_DATA');
  assert.equal(calls, 0);
  assert.equal(svc.status().tasks[0].lastResult?.status, 'SKIPPED_UNCONFIGURED');
  assert.equal(svc.status().tasks[0].lastAutoSyncAt, null);
});

test('rolling 24h cap: extra runs are skipped, then allowed after the window', async () => {
  const c = fakeClock();
  let calls = 0;
  const svc = new AutoSyncService([task({ maxRunsPerDay: 3, run: async () => (calls++, { status: 'SUCCESS' }) })], opts(c));
  for (let i = 0; i < 5; i++) await svc.runTask('TWELVE_DATA');
  assert.equal(calls, 3);
  assert.equal(svc.status().tasks[0].lastResult?.status, 'SKIPPED_QUOTA');
  await c.advance(24 * 60 * MIN + 1);
  await svc.runTask('TWELVE_DATA');
  assert.equal(calls, 4);
});

test('hung run times out and counts as failure', async () => {
  const c = fakeClock();
  const svc = new AutoSyncService([task({ run: () => new Promise<AutoSyncRunResult>(() => undefined) })], { ...opts(c), runTimeoutMs: 5 * MIN });
  const p = svc.runTask('TWELVE_DATA');
  await c.advance(6 * MIN);
  await p;
  assert.equal(svc.status().tasks[0].lastResult?.status, 'FAILED');
  assert.equal(svc.status().tasks[0].running, false);
});

test('healthFor maps provider id; null for unmapped', async () => {
  const c = fakeClock();
  const svc = new AutoSyncService([task({ run: async () => ({ status: 'SUCCESS' }) })], opts(c));
  await svc.runTask('TWELVE_DATA');
  assert.equal(svc.healthFor('TWELVE_DATA')?.lastResult?.status, 'SUCCESS');
  assert.equal(svc.healthFor('FMP_COMMODITIES'), null);
});

test('isAutoSyncEnabled: default on, off by flag, off in tests', () => {
  assert.equal(isAutoSyncEnabled({}), true);
  assert.equal(isAutoSyncEnabled({ AUTO_SYNC_ENABLED: 'false' }), false);
  assert.equal(isAutoSyncEnabled({ NODE_ENV: 'test' }), false);
  assert.equal(isAutoSyncEnabled({ NODE_TEST_CONTEXT: 'child' }), false);
});

test('parseIntervalOverrides ignores garbage, floors minutes', () => {
  assert.deepEqual(parseIntervalOverrides('YAHOO=15, twelve_data=90,FOO=5,EIA=0,USDA=abc'), { YAHOO: 15 * MIN, TWELVE_DATA: 90 * MIN });
  assert.deepEqual(parseIntervalOverrides(undefined), {});
});

test('default schedule and quota caps (fake providers, no network)', async () => {
  const calls: string[][] = [];
  const tasks = buildAutoSyncTasks({
    env: { TWELVEDATA_API_KEY: 'x', ALPHAVANTAGE_API_KEY: 'x', EIA_API_KEY: 'x', USDA_API_KEY: '', YAHOO_ENABLED: 'true', AUTO_SYNC_INTERVALS: 'YAHOO=10' },
    runYahooHistory: async () => ({ results: [{ status: 'OK' }] }),
    syncAll: async ({ only }) => {
      calls.push(only);
      return { outcomes: [{ providerId: only[0], status: only[0] === 'EIA_ENERGY' ? 'DEGRADED' : 'CONNECTED', message: 'm', error: 'eia down' }] };
    },
  });
  const by = Object.fromEntries(tasks.map((t) => [t.id, t]));
  assert.equal(by.YAHOO.intervalMs, 10 * MIN);
  assert.equal(by.TWELVE_DATA.intervalMs, 60 * MIN);
  assert.equal(by.ALPHA_VANTAGE.intervalMs, 8 * 60 * MIN);
  assert.equal(by.ALPHA_VANTAGE.maxRunsPerDay, 3); // 3 runs x 3 calls = 9 <= 25/day
  assert.equal(by.EIA.intervalMs, 12 * 60 * MIN);
  assert.equal(by.USDA.enabled(), false);
  assert.equal(by.YAHOO.enabled(), true);
  assert.deepEqual(await by.TWELVE_DATA.run(), { status: 'SUCCESS', message: 'm' });
  assert.deepEqual(await by.EIA.run(), { status: 'FAILED', message: 'eia down' });
  assert.equal((await by.YAHOO.run()).status, 'SUCCESS');
  assert.deepEqual(calls, [['TWELVE_DATA'], ['EIA_ENERGY']]);
});

test('yahoo task fails when every instrument failed, skipped when disabled', async () => {
  const mk = (r: { enabled?: boolean; results: Array<{ status: string }> }) =>
    buildAutoSyncTasks({ env: { YAHOO_ENABLED: 'true' }, runYahooHistory: async () => r, syncAll: async () => ({ outcomes: [] }) }).find((t) => t.id === 'YAHOO')!;
  assert.equal((await mk({ results: [{ status: 'FAILED' }, { status: 'UNAVAILABLE' }] }).run()).status, 'FAILED');
  assert.equal((await mk({ enabled: false, results: [] }).run()).status, 'SKIPPED_UNCONFIGURED');
  const off = buildAutoSyncTasks({ env: {}, syncAll: async () => ({ outcomes: [] }) }).find((t) => t.id === 'YAHOO')!;
  assert.equal(off.enabled(), false);
});

test('lastResult message never exposes api keys or filesystem paths', async () => {
  const c = fakeClock();
  const svc = new AutoSyncService(
    [task({ run: async () => ({ status: 'FAILED', message: 'GET https://x.test/q?api_key=SECRET123 failed at C:/Users/Bob/app/db.sqlite' }) })],
    opts(c)
  );
  await svc.runTask('TWELVE_DATA');
  const msg = svc.status().tasks[0].lastResult?.message ?? '';
  assert.ok(!msg.includes('SECRET123'));
  assert.ok(!msg.includes('Bob'));
});

test('D2: SKIPPED_QUOTA is not a failure and delays the next run until retryAtMs', async () => {
  const c = fakeClock();
  const retryAt = c.now() + 6 * 60 * MIN;
  let calls = 0;
  const svc = new AutoSyncService([task({ run: async () => (calls++, { status: 'SKIPPED_QUOTA', message: 'Hết lượt', retryAtMs: retryAt }) })], opts(c));
  svc.start();
  await c.advance(2000);
  assert.equal(calls, 1);
  assert.equal(svc.status().tasks[0].consecutiveFailures, 0);
  assert.equal(svc.status().tasks[0].lastResult?.status, 'SKIPPED_QUOTA');
  await c.advance(5 * 60 * MIN);
  assert.equal(calls, 1, 'no retry before quota resets');
  await c.advance(61 * MIN);
  assert.equal(calls, 2);
  svc.stop();
});
