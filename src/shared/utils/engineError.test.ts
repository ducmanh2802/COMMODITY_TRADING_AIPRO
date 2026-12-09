import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyEngineError, engineErrorKey } from './engineError.ts';
import { vi, en } from '../../i18n/dict/trendreason.ts';

test('classifies known engine messages', () => {
  const c = classifyEngineError;
  assert.equal(c('Contract specifications for NYMEX:CL are not verified.'), 'SPECS_UNVERIFIED');
  assert.equal(c('Insufficient validated complete candles (10 available, need >= 60).'), 'TOO_FEW_BARS');
  assert.equal(c('Not enough bars (50) for 4 folds: each out-of-sample window needs >= 20 bars.'), 'TOO_FEW_BARS');
  assert.equal(c('Need at least 5 trades for a meaningful Monte Carlo (got 2).'), 'TOO_FEW_TRADES');
  assert.equal(c('Invalid strategy parameters: x'), 'INVALID_PARAMS');
  assert.equal(c('Grid has 900 combinations (max 200).'), 'INVALID_PARAMS');
  assert.equal(c('folds must be an integer 2-10.'), 'INVALID_SETTINGS');
  assert.equal(c('weird'), 'OTHER');
  assert.equal(c(undefined), 'OTHER');
});
test('every code has vi and en text', () => {
  for (const code of ['SPECS_UNVERIFIED', 'INVALID_PARAMS', 'TOO_FEW_BARS', 'TOO_FEW_TRADES', 'INVALID_SETTINGS', 'OTHER']) {
    const k = engineErrorKey(code === 'OTHER' ? 'x' : { SPECS_UNVERIFIED: 'Contract specifications for A are not verified', INVALID_PARAMS: 'Invalid strategy parameters', TOO_FEW_BARS: 'Insufficient validated', TOO_FEW_TRADES: 'Need at least 3 trades', INVALID_SETTINGS: 'folds must be an integer' }[code]);
    assert.ok((vi as Record<string, string>)[k] && (en as Record<string, string>)[k], k);
  }
});
