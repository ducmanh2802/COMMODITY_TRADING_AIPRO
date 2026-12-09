import test from 'node:test';
import assert from 'node:assert/strict';
import { TREND_REASON_CODES, isTrendReasonCode, trendReasonKey } from './trendReason.ts';
import { vi } from '../../i18n/dict/trendreason.ts';
import { en } from '../../i18n/dict/trendreason.ts';

test('every code has a vi and en key', () => {
  for (const c of TREND_REASON_CODES) {
    assert.ok((vi as Record<string, string>)[`trr.${c}`], `vi ${c}`);
    assert.ok((en as Record<string, string>)[`trr.${c}`], `en ${c}`);
    assert.equal(trendReasonKey(c), `trr.${c}`);
  }
});
test('unknown code falls back to generic key', () => {
  assert.equal(isTrendReasonCode('NOPE'), false);
  assert.equal(trendReasonKey('NOPE'), 'trr.NO_INSTRUMENT_DATA');
  assert.equal(trendReasonKey(undefined), 'trr.NO_INSTRUMENT_DATA');
});
