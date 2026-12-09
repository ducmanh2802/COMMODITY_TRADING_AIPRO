import test from 'node:test';
import assert from 'node:assert/strict';
import type { InstrumentDefinition } from '../../src/shared/types/instrument.ts';
import { buildTrendRow } from './trendBoard.ts';

const inst = { exchangeSymbol: 'CL', exchange: 'NYMEX', productName: 'Crude' } as unknown as InstrumentDefinition;

test('buildTrendRow does not leak paths or keys from loader errors', async () => {
  const row = await buildTrendRow(inst, 'D1', async () => {
    throw new Error('ENOENT: C:/Users/Bob/proj/data/market.db api_key=SECRET123');
  });
  assert.equal(row.hasData, false);
  assert.equal(row.reasonCode, 'LOAD_FAILED');
  assert.ok(!row.reason?.includes('Bob'));
  assert.ok(!row.reason?.includes('SECRET123'));
});
