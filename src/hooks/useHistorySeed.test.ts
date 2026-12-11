import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistorySeedStore } from './useHistorySeed';

type Body = { historySeed?: { seeding?: boolean; pending?: string[] } } | null;

function harness(bodies: Body[], opts: { hidden?: () => boolean } = {}) {
  let calls = 0;
  const timers: Array<{ fn: () => void; ms: number; id: number; live: boolean }> = [];
  const store = createHistorySeedStore({
    fetchStatus: async () => bodies[Math.min(calls++, bodies.length - 1)],
    intervalMs: 5000,
    isHidden: opts.hidden,
    setT: (fn, ms) => {
      const t = {
        fn: () => {
          t.live = false;
          fn();
        },
        ms,
        id: timers.length,
        live: true,
      };
      timers.push(t);
      return t.id;
    },
    clearT: (id) => {
      const t = timers[id as number];
      if (t) t.live = false;
    },
  });
  const liveTimers = () => timers.filter((t) => t.live);
  const flush = () => new Promise((r) => setImmediate(r));
  return { store, liveTimers, calls: () => calls, flush };
}

test('polls every 5s while seeding, stops when done', async () => {
  const h = harness([
    { historySeed: { seeding: true, pending: ['KC'] } },
    { historySeed: { seeding: true, pending: [] } },
    { historySeed: { seeding: false } },
  ]);
  h.store.subscribe(() => {});
  await h.flush();
  assert.equal(h.store.getSnapshot().seeding, true);
  assert.deepEqual(h.store.getSnapshot().pending, ['KC']);
  assert.equal(h.liveTimers().length, 1);
  assert.equal(h.liveTimers()[0].ms, 5000);
  h.liveTimers()[0].fn();
  await h.flush();
  assert.equal(h.calls(), 2);
  h.liveTimers()[0].fn();
  await h.flush();
  assert.equal(h.calls(), 3);
  assert.equal(h.store.getSnapshot().seeding, false);
  assert.equal(h.liveTimers().length, 0);
});

test('absent historySeed: one fetch, no polling', async () => {
  const h = harness([{}]);
  h.store.subscribe(() => {});
  await h.flush();
  assert.equal(h.store.getSnapshot().seeding, false);
  assert.equal(h.liveTimers().length, 0);
  assert.equal(h.calls(), 1);
});

test('fetch failure stops polling and reports not seeding', async () => {
  const h = harness([null]);
  h.store.subscribe(() => {});
  await h.flush();
  assert.equal(h.store.getSnapshot().seeding, false);
  assert.equal(h.liveTimers().length, 0);
});

test('hidden tab: no timer; wake resumes', async () => {
  let hidden = true;
  const h = harness([{ historySeed: { seeding: true, pending: [] } }, { historySeed: { seeding: false } }], {
    hidden: () => hidden,
  });
  h.store.subscribe(() => {});
  await h.flush();
  assert.equal(h.liveTimers().length, 0);
  hidden = false;
  h.store.wake();
  await h.flush();
  assert.equal(h.calls(), 2);
  assert.equal(h.store.getSnapshot().seeding, false);
});

test('last unsubscribe clears timer; single shared poller for many subscribers', async () => {
  const h = harness([{ historySeed: { seeding: true, pending: [] } }]);
  const u1 = h.store.subscribe(() => {});
  const u2 = h.store.subscribe(() => {});
  await h.flush();
  assert.equal(h.calls(), 1);
  assert.equal(h.liveTimers().length, 1);
  u1();
  assert.equal(h.liveTimers().length, 1);
  u2();
  assert.equal(h.liveTimers().length, 0);
});

test('notifies listeners on change', async () => {
  const h = harness([{ historySeed: { seeding: true, pending: [] } }]);
  let n = 0;
  h.store.subscribe(() => n++);
  await h.flush();
  assert.equal(n, 1);
});

test('transient fetch failure while seeding keeps seeding and retries; gives up after 3 failures', async () => {
  const h = harness([{ historySeed: { seeding: true, pending: ['ZS'] } }, null, null, { historySeed: { seeding: true, pending: ['ZS'] } }, null, null, null]);
  h.store.subscribe(() => {});
  await h.flush();
  for (let i = 0; i < 2; i++) {
    h.liveTimers()[0].fn();
    await h.flush();
    assert.equal(h.store.getSnapshot().seeding, true, `after failure ${i + 1}`);
    assert.equal(h.liveTimers().length, 1);
  }
  h.liveTimers()[0].fn(); // recovery resets the failure counter
  await h.flush();
  assert.equal(h.store.getSnapshot().seeding, true);
  for (let i = 0; i < 2; i++) {
    h.liveTimers()[0].fn();
    await h.flush();
    assert.equal(h.store.getSnapshot().seeding, true);
  }
  h.liveTimers()[0].fn();
  await h.flush();
  assert.equal(h.store.getSnapshot().seeding, false);
  assert.equal(h.liveTimers().length, 0);
});
