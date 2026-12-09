import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyEngineError, engineErrorKey, withEngineErrorCode } from './engineError.ts';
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
test('engineErrorKey prefers server errorCode, falls back to regex', () => {
  assert.equal(engineErrorKey('Need at least 3 trades', 'INVALID_PARAMS'), 'ee.INVALID_PARAMS');
  assert.equal(engineErrorKey('totally different text', 'TOO_FEW_BARS'), 'ee.TOO_FEW_BARS');
  assert.equal(engineErrorKey('Need at least 3 trades'), 'ee.TOO_FEW_TRADES');
  assert.equal(engineErrorKey('Need at least 3 trades', 'bogus'), 'ee.TOO_FEW_TRADES');
  assert.equal(engineErrorKey(undefined, undefined), 'ee.OTHER');
});
test('withEngineErrorCode adds code only to failed results', () => {
  assert.equal(withEngineErrorCode({ valid: false, error: 'Need at least 5 trades for x' }).errorCode, 'TOO_FEW_TRADES');
  assert.equal(withEngineErrorCode({ valid: false, error: 'Contract specifications for A are not verified' }).errorCode, 'SPECS_UNVERIFIED');
  assert.equal(withEngineErrorCode({ valid: false, error: 'zzz' }).errorCode, 'OTHER');
  assert.equal('errorCode' in withEngineErrorCode({ valid: true }), false);
});
