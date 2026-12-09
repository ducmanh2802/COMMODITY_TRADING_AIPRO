import assert from 'node:assert/strict';
import test from 'node:test';
import { instrumentRepository } from './instrumentRegistry.ts';
import { canonicalSymbol, resolveSymbolAlias } from '../../src/shared/utils/symbolAliases.ts';
import { parseWatchlist } from '../../src/shared/watchlist/watchlist.ts';
import { FredMacroAdapter } from '../providers/externalAdapters.ts';

test('rubber contract: TRU is the MXV code; legacy JRU and ids still resolve to the same instrument', async () => {
  const byTru = await instrumentRepository.findBySymbol('TRU');
  assert.ok(byTru);
  assert.equal(byTru.id, 'MXV:JRU'); // internal id kept for stored data
  assert.equal(byTru.exchangeSymbol, 'TRU');
  assert.equal(byTru.mxvMapping?.mxvSymbol, 'TRU');
  assert.equal(byTru.specification.contractSize, 5000);
  assert.equal(byTru.specification.minimumTickSize, 0.1);
  assert.equal(byTru.specification.quotationUnit, 'JPY/kg');
  assert.equal(byTru.specification.verificationStatus, 'UNVERIFIED');
  for (const key of ['JRU', 'jru', 'MXV:JRU', 'MXV:TRU', ' tru ']) {
    assert.equal((await instrumentRepository.findBySymbol(key))?.id, 'MXV:JRU', key);
  }
});

test('alias helpers only touch the rubber legacy code', () => {
  assert.equal(canonicalSymbol('JRU'), 'TRU');
  assert.equal(canonicalSymbol('RC'), 'RC');
  assert.equal(resolveSymbolAlias('mxv:tru'), 'MXV:JRU');
  assert.equal(resolveSymbolAlias('zce'), 'ZCE');
});

test('stored watchlist rows with JRU resolve to TRU without migration', () => {
  const raw = JSON.stringify({ v: 1, items: [{ instrumentId: 'JRU', note: 'cu', zone: null }, { instrumentId: 'TRU', note: '', zone: null }] });
  const items = parseWatchlist(raw);
  assert.deepEqual(items.map((i) => i.instrumentId), ['TRU']); // duplicate collapsed
  assert.equal(items[0].note, 'cu');
});

test('benchmark quote lookup accepts TRU and legacy JRU', () => {
  const fred = new FredMacroAdapter();
  assert.equal(fred.getBenchmarkQuote('TRU'), fred.getBenchmarkQuote('JRU'));
});
