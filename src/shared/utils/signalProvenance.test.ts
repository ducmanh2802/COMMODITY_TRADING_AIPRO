import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSignalProvenance } from './signalProvenance.ts';

test('formats provenance in Vietnam time', () => {
  const r = formatSignalProvenance({ asOf: '2026-01-01T12:00:00.000Z', source: 'VENDOR_YAHOO', timeframe: 'H4' }, 'D1');
  assert.deepEqual(r, { timeframe: 'H4', asOf: '01/01/2026, 19:00:00', source: 'VENDOR_YAHOO' });
});

test('null for missing or invalid asOf; falls back to timeframe', () => {
  assert.equal(formatSignalProvenance(null, 'H4'), null);
  assert.equal(formatSignalProvenance({ asOf: null }, 'H4'), null);
  assert.equal(formatSignalProvenance({ asOf: 'garbage' }, 'H4'), null);
  assert.equal(formatSignalProvenance({ asOf: '2026-01-01T12:00:00Z' }, 'H4')?.timeframe, 'H4');
});
