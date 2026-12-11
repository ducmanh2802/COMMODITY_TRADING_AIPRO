import test from 'node:test';
import assert from 'node:assert/strict';
import { CBOT_EARLY_CLOSES } from './cbotEarlyCloses.ts';
import { cbotOpenMsBetween, cbotSessionState } from './cbotSession.ts';
import { classifyYahooFreshness, YAHOO_SYMBOL_MAP } from '../providers/yahooAdapter.ts';

const MIN = 60_000;
/** CST (UTC-6) winter dates: Tue 2027-01-12, Fri 15, Sat 16, Sun 17, Mon 18 (MLK, CME closed). */
const z = (iso: string) => Date.parse(iso);
const GRAINS = ['ZC', 'ZW', 'ZS', 'ZM', 'ZL', 'ZR'];
const fresh = (sym: string, tsIso: string, nowIso: string) => {
  const m = YAHOO_SYMBOL_MAP[sym];
  return classifyYahooFreshness(tsIso, m.delayMinutes, z(nowIso), null, { sessionCalendar: m.sessionCalendar, staleMarginMinutes: m.staleMarginMinutes });
};

test('all CBOT grain mappings use the session-aware calendar', () => {
  for (const s of GRAINS) assert.equal(YAHOO_SYMBOL_MAP[s].sessionCalendar, 'CBOT_GRAINS', s);
  assert.equal(YAHOO_SYMBOL_MAP.KC.sessionCalendar, undefined);
});

test('session state: open, break, closed, weekend, holiday', () => {
  assert.equal(cbotSessionState(z('2027-01-12T16:00:00Z')), 'OPEN'); // Tue 10:00 CT
  assert.equal(cbotSessionState(z('2027-01-12T14:00:00Z')), 'BREAK'); // Tue 08:00 CT
  assert.equal(cbotSessionState(z('2027-01-12T21:00:00Z')), 'CLOSED'); // Tue 15:00 CT
  assert.equal(cbotSessionState(z('2027-01-13T01:30:00Z')), 'OPEN'); // Tue 19:30 CT evening session
  assert.equal(cbotSessionState(z('2027-01-16T12:00:00Z')), 'CLOSED'); // Sat
  assert.equal(cbotSessionState(z('2027-01-15T20:00:00Z')), 'CLOSED'); // Fri 14:00 CT
  assert.equal(cbotSessionState(z('2027-01-18T01:30:00Z')), 'CLOSED'); // Sun 19:30 CT before MLK
  assert.equal(cbotSessionState(z('2027-01-18T18:00:00Z')), 'CLOSED'); // Mon MLK
});

test('open-minute counting skips break and close', () => {
  // Tue 07:30 CT -> 09:00 CT: 15 min + 30 min open (45 min break excluded)
  assert.equal(cbotOpenMsBetween(z('2027-01-12T13:30:00Z'), z('2027-01-12T15:00:00Z')), 45 * MIN);
  assert.equal(cbotOpenMsBetween(z('2027-01-12T15:00:00Z'), z('2027-01-12T15:00:00Z')), 0);
  assert.equal(cbotOpenMsBetween(z('2026-12-01T00:00:00Z'), z('2027-01-12T00:00:00Z')), null);
});

test('grains in session: DELAYED within delay+30 min, STALE beyond', () => {
  const now = '2027-01-12T16:00:00Z'; // Tue 10:00 CT
  for (const s of GRAINS) {
    assert.equal(fresh(s, '2027-01-12T15:48:00Z', now), 'DELAYED', `${s} 12 min`);
    assert.equal(fresh(s, '2027-01-12T15:25:00Z', now), 'DELAYED', `${s} 35 min (thin overnight gap, was STALE at 25)`);
    assert.equal(fresh(s, '2027-01-12T15:10:00Z', now), 'STALE', `${s} 50 min`);
  }
});

test('grains during the 07:45-08:30 CT break: last price is HISTORICAL, not STALE', () => {
  const now = '2027-01-12T14:00:00Z'; // 08:00 CT
  assert.equal(fresh('ZC', '2027-01-12T13:40:00Z', now), 'HISTORICAL');
  assert.equal(fresh('ZW', '2027-01-12T13:20:00Z', now), 'HISTORICAL'); // 25 open minutes
  assert.equal(fresh('ZS', '2027-01-12T12:30:00Z', now), 'STALE'); // 06:30 CT: 75 open minutes
});

test('grains after the close: HISTORICAL while the last tick is near the close, STALE if the feed was already dead', () => {
  const now = '2027-01-12T21:00:00Z'; // 15:00 CT, 100 min after the close
  assert.equal(fresh('ZC', '2027-01-12T19:19:00Z', now), 'HISTORICAL'); // last tick 13:19 CT
  assert.equal(fresh('ZC', '2027-01-12T17:00:00Z', now), 'STALE'); // last tick 11:00 CT: 140 open minutes
});

test('grains on the weekend and at the Sunday reopen', () => {
  assert.equal(fresh('ZC', '2027-01-15T19:19:00Z', '2027-01-16T12:00:00Z'), 'HISTORICAL'); // Fri close tick, Sat
  assert.equal(fresh('ZC', '2027-01-15T16:00:00Z', '2027-01-16T12:00:00Z'), 'STALE'); // Fri 10:00 CT tick: 200 open min
  assert.equal(fresh('ZC', '2027-01-15T19:19:00Z', '2027-01-18T01:05:00Z'), 'HISTORICAL'); // Sun 19:05 CT, MLK Monday: closed
  assert.equal(fresh('ZC', '2027-01-22T19:19:00Z', '2027-01-25T01:05:00Z'), 'DELAYED'); // Sun 19:05 CT, normal week: 5 open min
});

test('grains: invalid inputs unchanged', () => {
  const o = { sessionCalendar: 'CBOT_GRAINS' as const, staleMarginMinutes: 30 };
  assert.equal(classifyYahooFreshness(null, 10, z('2027-01-12T16:00:00Z'), null, o), 'UNAVAILABLE');
  assert.equal(classifyYahooFreshness('nope', 10, z('2027-01-12T16:00:00Z'), null, o), 'INVALID');
  assert.equal(classifyYahooFreshness('2027-01-12T16:05:00Z', 10, z('2027-01-12T16:00:00Z'), null, o), 'INVALID');
});

test('non-grain symbols keep the legacy delay+15 rule', () => {
  const ts = '2027-01-12T16:00:00Z';
  assert.equal(classifyYahooFreshness(ts, 30, z('2027-01-12T16:44:00Z')), 'DELAYED');
  assert.equal(classifyYahooFreshness(ts, 30, z('2027-01-12T16:46:00Z')), 'STALE');
});

test('early close mechanism (SYNTHETIC date 2027-01-13 Wed, close 12:05 CT; not a real CME early close)', () => {
  CBOT_EARLY_CLOSES['2027-01-13'] = '12:05';
  try {
    assert.equal(cbotSessionState(z('2027-01-13T17:50:00Z')), 'OPEN'); // 11:50 CT
    assert.equal(cbotSessionState(z('2027-01-13T18:10:00Z')), 'CLOSED'); // 12:10 CT
    assert.equal(cbotSessionState(z('2027-01-13T01:30:00Z')), 'OPEN'); // Tue evening before still opens
    assert.equal(cbotSessionState(z('2027-01-14T01:30:00Z')), 'OPEN'); // Wed evening session unaffected
    assert.equal(fresh('ZC', '2027-01-13T18:04:00Z', '2027-01-13T18:30:00Z'), 'HISTORICAL'); // tick 12:04, now 12:30
    assert.equal(fresh('ZC', '2027-01-13T17:50:00Z', '2027-01-13T17:58:00Z'), 'DELAYED');
    // 11:55 -> 12:20 CT: only 10 open minutes
    assert.equal(cbotOpenMsBetween(z('2027-01-13T17:55:00Z'), z('2027-01-13T18:20:00Z')), 10 * MIN);
  } finally {
    delete CBOT_EARLY_CLOSES['2027-01-13'];
  }
  assert.equal(cbotSessionState(z('2027-01-13T18:10:00Z')), 'OPEN'); // normal day again
});
