import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeMessage } from './sanitizeMessage.ts';

test('redacts api keys in URLs and bearer tokens', () => {
  const s = sanitizeMessage('GET https://x.test/v1?series=a&api_key=SECRET123&b=1 failed; Authorization: Bearer abcdef123456');
  assert.ok(!s.includes('SECRET123'));
  assert.ok(!s.includes('abcdef123456'));
  assert.match(s, /api_key=\[redacted\]/);
});

test('redacts windows and posix absolute paths', () => {
  const s = sanitizeMessage('ENOENT: open C:/Users/Bob/app/data/market.db and /home/bob/app/x.json');
  assert.ok(!s.includes('Bob'));
  assert.ok(!s.includes('/home/bob'));
  assert.match(s, /\[path\]/);
});

test('keeps plain text, accepts Error, truncates', () => {
  assert.equal(sanitizeMessage('Yahoo: 3 instrument(s) checked.'), 'Yahoo: 3 instrument(s) checked.');
  assert.equal(sanitizeMessage(new Error('boom')), 'boom');
  assert.equal(sanitizeMessage(undefined), '');
  assert.ok(sanitizeMessage('x'.repeat(1000)).length <= 303);
});
