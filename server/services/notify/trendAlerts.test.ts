import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { TrendBoardRow, TrendLabel } from '../../../src/shared/types/analysis.ts';
import { registerNotifyRoutes } from '../../routes/notify.ts';
import { buildSchedulerJobs } from '../../scheduler/jobs.ts';
import { ChannelStore, type PushSubscriptionJson } from './channelStore.ts';
import type { Channels, PushResult, PushSender } from './channels.ts';
import { detectTrendChange, runTrendAlertCheck, trendAlertMessage, type TrendObservation } from './trendAlerts.ts';

const EP = 'https://fcm.googleapis.com/fcm/send/t1';
const sub: PushSubscriptionJson = { endpoint: EP, keys: { p256dh: 'p', auth: 'a' } };
const obs = (label: TrendLabel, barTs: string, score = 3): TrendObservation => ({ label, barTs, score, available: 7 });

class FakePush implements PushSender {
  sent: Array<{ body: string; url?: string }> = [];
  result: PushResult = 'ok';
  async send(_s: PushSubscriptionJson, p: { title: string; body: string; url?: string }) {
    this.sent.push({ body: p.body, url: p.url });
    return this.result;
  }
}
function row(symbol: string, label: TrendLabel, ts: string, score = 3): TrendBoardRow {
  return { symbol, hasData: true, lastTimestamp: ts, vote: { label, score, availableRules: 7 } } as unknown as TrendBoardRow;
}
const DAY = 86_400_000;
const T0 = Date.parse('2026-03-02T12:00:00Z');

test('detect: first observation is a silent baseline', () => {
  const d = detectTrendChange(null, obs('UP', '2026-03-01T00:00:00Z'), '2026-03-02');
  assert.equal(d.alert, false);
  assert.equal(d.next.label, 'UP');
});
test('detect: same bar or older bar never alerts (no intraday flapping)', () => {
  const prev = { label: 'SIDEWAYS' as const, barTs: '2026-03-01T00:00:00Z', alertDay: null };
  assert.equal(detectTrendChange(prev, obs('UP', '2026-03-01T00:00:00Z'), '2026-03-02').alert, false);
  assert.equal(detectTrendChange(prev, obs('UP', '2026-02-27T00:00:00Z'), '2026-03-02').next, prev);
});
test('detect: new bar + label change alerts once per day', () => {
  const prev = { label: 'SIDEWAYS' as const, barTs: '2026-02-27T00:00:00Z', alertDay: null };
  const a = detectTrendChange(prev, obs('UP', '2026-03-01T00:00:00Z'), '2026-03-02');
  assert.equal(a.alert, true);
  assert.equal(a.next.alertDay, '2026-03-02');
  const b = detectTrendChange(a.next, obs('DOWN', '2026-03-02T00:00:00Z'), '2026-03-02');
  assert.equal(b.alert, false); // same day: dropped, state still advances
  assert.equal(b.next.label, 'DOWN');
  assert.equal(detectTrendChange(b.next, obs('UP', '2026-03-03T00:00:00Z'), '2026-03-03').alert, true);
});
test('detect: unchanged label on a new bar does not alert', () => {
  const prev = { label: 'UP' as const, barTs: '2026-02-27T00:00:00Z', alertDay: null };
  const d = detectTrendChange(prev, obs('UP', '2026-03-01T00:00:00Z'), '2026-03-02');
  assert.equal(d.alert, false);
  assert.equal(d.next.barTs, '2026-03-01T00:00:00Z');
});

test('message vi/en', () => {
  assert.equal(
    trendAlertMessage('GC', 'SIDEWAYS', 'UP', 4, 7, 'vi'),
    'GC: xu hướng đổi từ Đi ngang sang Tăng (điểm 4/7). Đây là mô tả trạng thái, không phải khuyến nghị.',
  );
  assert.match(trendAlertMessage('GC', 'UP', 'DOWN', -3, 7, 'en'), /from Up to Down \(score -3\/7\)\. This describes a state/);
});

test('job: baseline, change alert once/day, opt-out untouched, gone removes', async () => {
  const st = new ChannelStore(':memory:');
  const push = new FakePush();
  st.upsertPush(sub, false, [], 0);
  let rows = [row('GC', 'SIDEWAYS', '2026-02-27T00:00:00Z')];
  let now = T0;
  const run = () => runTrendAlertCheck({ store: st, push, getRows: async () => rows, now: () => now });

  assert.equal(await run(), 0); // opt-out: nothing tracked
  assert.equal(st.getTrendState(EP, 'GC'), null);

  st.setPushTrend(EP, ['GC'], 'vi');
  assert.equal(await run(), 0); // baseline
  assert.equal(st.getTrendState(EP, 'GC')?.label, 'SIDEWAYS');

  rows = [row('GC', 'UP', '2026-03-01T00:00:00Z', 4)];
  assert.equal(await run(), 1);
  assert.match(push.sent[0].body, /^GC: xu hướng đổi từ Đi ngang sang Tăng \(điểm 4\/7\)/);
  assert.equal(push.sent[0].url, '/ky-thuat');
  assert.equal(await run(), 0); // recompute on same bar

  rows = [row('GC', 'DOWN', '2026-03-02T00:00:00Z', -3)];
  assert.equal(await run(), 0); // second change the same day: dropped
  now = T0 + DAY;
  rows = [row('GC', 'UP', '2026-03-03T00:00:00Z', 3)];
  assert.equal(await run(), 1);

  push.result = 'gone';
  rows = [row('GC', 'DOWN', '2026-03-04T00:00:00Z', -3)];
  now = T0 + 2 * DAY;
  await run();
  assert.equal(st.pushCount(), 0);
  assert.equal(st.listPushTrend().length, 0);
});

test('job: send error keeps state so it retries; no data row is skipped', async () => {
  const st = new ChannelStore(':memory:');
  const push = new FakePush();
  st.upsertPush(sub, false, [], 0);
  st.setPushTrend(EP, ['GC', 'ZZ'], 'en');
  let rows = [row('GC', 'SIDEWAYS', '2026-02-27T00:00:00Z')];
  const run = () => runTrendAlertCheck({ store: st, push, getRows: async () => rows, now: () => T0 });
  await run();
  rows = [row('GC', 'UP', '2026-03-01T00:00:00Z')];
  push.result = 'error';
  assert.equal(await run(), 0);
  push.result = 'ok';
  assert.equal(await run(), 1);
  assert.match(push.sent.at(-1)!.body, /trend changed from Sideways to Up/);
});

test('routes: subscribe default off; opt-in stores symbols; unsubscribe clears; validation', async () => {
  const st = new ChannelStore(':memory:');
  const channels: Channels = { store: st, vapidPublicKey: 'PUB', push: new FakePush(), email: null, baseUrl: null };
  const app = express();
  app.use(express.json());
  registerNotifyRoutes(app, { env: {}, service: null, channels });
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const off = await (await fetch(`${base}/api/notify/push/subscribe`, json({ subscription: sub }))).json();
    assert.equal(off.trendAlerts, false);
    assert.equal(st.listPushTrend().length, 0);
    const on = await (await fetch(`${base}/api/notify/push/subscribe`, json({ subscription: sub, trendAlerts: true, trendSymbols: ['GC', 'GC', 'ZC=F'], lang: 'en' }))).json();
    assert.equal(on.trendAlerts, true);
    assert.deepEqual(st.getPushTrend(EP), { symbols: ['GC', 'ZC=F'], lang: 'en' });
    assert.equal((await fetch(`${base}/api/notify/push/subscribe`, json({ subscription: sub, trendAlerts: true, trendSymbols: ['bad symbol!'] }))).status, 400);
    await fetch(`${base}/api/notify/push/subscribe`, json({ subscription: sub, trendAlerts: false }));
    assert.equal(st.getPushTrend(EP), null);
    await fetch(`${base}/api/notify/push/subscribe`, json({ subscription: sub, trendAlerts: true, trendSymbols: ['GC'] }));
    await fetch(`${base}/api/notify/push/unsubscribe`, json({ endpoint: EP }));
    assert.equal(st.getPushTrend(EP), null);
  } finally {
    srv.close();
  }
});

test('scheduler: trend-alerts job only when provided', () => {
  assert.equal(buildSchedulerJobs({ env: {} }).some((j) => j.id === 'trend-alerts'), false);
  assert.equal(buildSchedulerJobs({ env: {}, trendAlerts: async () => 0 }).some((j) => j.id === 'trend-alerts'), true);
});
