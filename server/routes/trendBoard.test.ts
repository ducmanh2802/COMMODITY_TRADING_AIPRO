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

test('refresh=1 is throttled inside min interval and flagged', async () => {
  const express = (await import('express')).default;
  const { registerTrendBoardRoutes } = await import('./trendBoard.ts');
  let calls = 0;
  let clock = 1_000_000;
  const app = express();
  registerTrendBoardRoutes(app, {
    listInstruments: async () => {
      calls += 1;
      return [];
    },
    loadCandles: async () => ({ candles: [] }) as never,
    now: () => clock,
    minRefreshMs: 60_000,
  });
  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;
    const get = async () => (await fetch(`http://127.0.0.1:${port}/api/analysis/trend-board?timeframe=D1&refresh=1`)).json() as Promise<Record<string, unknown>>;
    const a = await get();
    assert.equal(a.refreshThrottled, undefined);
    assert.equal(calls, 1);
    clock += 10_000;
    const b = await get();
    assert.equal(b.refreshThrottled, true);
    assert.equal(calls, 1);
    clock += 60_000;
    const c = await get();
    assert.equal(c.refreshThrottled, undefined);
    assert.equal(calls, 2);
  } finally {
    server.close();
  }
});
