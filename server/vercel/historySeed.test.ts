import assert from 'node:assert/strict';
import test from 'node:test';
import { createHistorySeeder, type HistorySeederDeps, type SeedInstrument, type SeedOutcome } from './historySeed.ts';
import { createLazyRefresher, historySeedEnabled } from './handler.ts';

const INSTS: SeedInstrument[] = ['ZS', 'ZC', 'KC', 'XX'].map((s) => ({ id: `id-${s}`, exchangeSymbol: s }));

function mk(over: Partial<HistorySeederDeps> = {}, calls: string[] = []) {
  return createHistorySeeder({
    enabled: () => true,
    listInstruments: async () => INSTS,
    dailyBarCount: async () => 0,
    seedOne: async (i): Promise<SeedOutcome> => {
      calls.push(i.exchangeSymbol);
      return 'seeded';
    },
    symbols: ['ZS', 'ZC', 'KC'],
    ...over,
  });
}

test('seeds only configured symbols that exist and are sparse', async () => {
  const calls: string[] = [];
  const s = mk({ dailyBarCount: async (i) => (i.exchangeSymbol === 'ZC' ? 500 : 3), symbols: ['ZS', 'ZC', 'NOPE'] }, calls);
  await s.start();
  assert.deepEqual(calls, ['ZS']);
  assert.equal(s.state().status, 'done');
  assert.deepEqual(s.state().seeded, ['ZS']);
});

test('skips when not enabled (not VERCEL) without touching provider', async () => {
  const calls: string[] = [];
  const s = mk({ enabled: () => false }, calls);
  await s.start();
  assert.equal(calls.length, 0);
  assert.equal(s.state().status, 'idle');
});

test('skips when data already exists', async () => {
  const calls: string[] = [];
  const s = mk({ dailyBarCount: async () => 1000 }, calls);
  await s.start();
  assert.equal(calls.length, 0);
  assert.equal(s.state().status, 'skipped');
  assert.equal(s.isSeeding(), false);
});

test('dedupes concurrent starts and respects retry cooldown', async () => {
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const s = mk({ seedOne: async (i) => (await gate, calls.push(i.exchangeSymbol), 'seeded') });
  const a = s.start();
  const b = s.start();
  assert.equal(a, b);
  assert.equal(s.isSeeding(), true);
  assert.equal(s.state().status, 'seeding');
  release();
  await a;
  assert.equal(calls.length, 3);
  await s.start(); // cooldown: no second run
  assert.equal(calls.length, 3);
});

test('concurrency is limited', async () => {
  let active = 0;
  let peak = 0;
  const s = mk({
    concurrency: 2,
    seedOne: async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return 'seeded';
    },
  });
  await s.start();
  assert.equal(peak, 2);
});

test('time budget bounds the run; unfinished symbols are reported failed, not seeded', async () => {
  const s = mk({
    concurrency: 1,
    budgetMs: 30,
    seedOne: () => new Promise<SeedOutcome>((r) => setTimeout(() => r('seeded'), 200)),
  });
  const t0 = Date.now();
  await s.start();
  assert.ok(Date.now() - t0 < 150);
  const st = s.state();
  assert.equal(st.status, 'done');
  assert.equal(st.pending.length, 0);
  assert.deepEqual(st.seeded, []);
  assert.ok(st.failed.length >= 1);
});

test('provider failures are logged, never thrown', async () => {
  const logs: string[] = [];
  const s = mk({
    seedOne: async () => {
      throw new Error('boom');
    },
    log: (m) => logs.push(m),
  });
  await assert.doesNotReject(s.start());
  assert.equal(s.state().failed.length, 3);
  assert.ok(logs.some((l) => l.includes('boom')));
  const s2 = mk({ listInstruments: async () => Promise.reject(new Error('db down')), log: (m) => logs.push(m) });
  await assert.doesNotReject(s2.start());
  assert.ok(logs.some((l) => l.includes('db down')));
});

test('disabled provider (YAHOO off) stops the run as skipped', async () => {
  const calls: string[] = [];
  const s = mk({ seedOne: async (i) => (calls.push(i.exchangeSymbol), 'disabled') as unknown as SeedOutcome, concurrency: 1 });
  await s.start();
  assert.equal(calls.length, 1);
  assert.equal(s.state().status, 'skipped');
});

test('historySeedEnabled: needs VERCEL + YAHOO_ENABLED, off under node:test or opt-out', () => {
  assert.equal(historySeedEnabled({ YAHOO_ENABLED: 'true' }), false);
  assert.equal(historySeedEnabled({ VERCEL: '1', YAHOO_ENABLED: 'true' }), true);
  assert.equal(historySeedEnabled({ VERCEL: '1', YAHOO_ENABLED: 'true', NODE_TEST_CONTEXT: 'child' }), false);
  assert.equal(historySeedEnabled({ VERCEL: '1', YAHOO_ENABLED: 'true', SERVERLESS_HISTORY_SEED: 'false' }), false);
  assert.equal(historySeedEnabled({ VERCEL: '1' }), false);
});

test('lazy refresher defers Yahoo while seeding, then runs', async () => {
  let seeding = true;
  let ran = 0;
  const r = createLazyRefresher({ runYahoo: async () => void ran++, syncMacro: null, waitMs: 10, deferYahooWhile: () => seeding });
  await r.ensureFresh(Date.now());
  assert.equal(ran, 0);
  seeding = false;
  await r.ensureFresh(Date.now());
  assert.equal(ran, 1);
});
