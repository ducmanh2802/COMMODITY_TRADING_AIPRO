import test from 'node:test';
import assert from 'node:assert/strict';
import { vi, en } from '../../i18n/dict/dataflag';
import { allFlagKeys, explainDataFlags, isMonthStamp, DATA_STATUS_IDS } from './dataFlagExplain';

test('every enum value has non-empty vi and en title and body', () => {
  for (const it of allFlagKeys()) {
    for (const k of [it.titleKey, it.bodyKey]) {
      assert.ok((vi as Record<string, string>)[k]?.trim(), `vi ${k}`);
      assert.ok((en as Record<string, string>)[k]?.trim(), `en ${k}`);
    }
  }
  assert.equal(DATA_STATUS_IDS.length, 6);
});

test('ROLL_MISMATCH, unofficial, benchmark, delay, monthly all explained', () => {
  const ids = explainDataFlags({ status: 'DELAYED', delayMinutes: 15, sourceQuality: 'UNOFFICIAL', consistencyFlag: 'ROLL_MISMATCH', kind: 'BENCHMARK', monthly: true, rollUnadjusted: true }).map((i) => i.id);
  assert.deepEqual(ids, ['DELAYED', 'BENCHMARK', 'SPOT_VS_FUTURES', 'MONTHLY_AVERAGE', 'DELAY', 'UNOFFICIAL', 'ROLL_MISMATCH', 'NOT_ROLL_ADJUSTED']);
  assert.match(vi['dfx.consistency.ROLL_MISMATCH.d'], /hai hợp đồng khác nhau/);
});

test('unknown status degrades to UNAVAILABLE; unknown flags are ignored; delay only when DELAYED', () => {
  assert.deepEqual(explainDataFlags({ status: 'WAT', sourceQuality: 'X', consistencyFlag: 'Y' }).map((i) => i.id), ['UNAVAILABLE']);
  assert.ok(!explainDataFlags({ status: 'CURRENT', delayMinutes: 15 }).some((i) => i.id === 'DELAY'));
  assert.equal(explainDataFlags({ status: 'DELAYED', delayMinutes: 15 }).find((i) => i.id === 'DELAY')?.params?.n, 15);
});

test('isMonthStamp recognises month-dated series only', () => {
  assert.ok(isMonthStamp('2026-10'));
  assert.ok(isMonthStamp('2026-10-01'));
  assert.ok(isMonthStamp('2026-10-01T00:00:00.000Z'));
  assert.ok(!isMonthStamp('2026-10-15'));
  assert.ok(!isMonthStamp(null));
});
