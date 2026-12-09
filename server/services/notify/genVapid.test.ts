import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatEnvLines, generateVapidKeys } from '../../../scripts/gen-vapid.ts';

const b64url = /^[A-Za-z0-9_-]+$/;

test('generateVapidKeys: base64url, public 65 bytes uncompressed, private 32 bytes', () => {
  const k = generateVapidKeys();
  assert.match(k.publicKey, b64url);
  assert.match(k.privateKey, b64url);
  const pub = Buffer.from(k.publicKey, 'base64url');
  assert.equal(pub.length, 65);
  assert.equal(pub[0], 0x04);
  assert.equal(Buffer.from(k.privateKey, 'base64url').length, 32);
  assert.notEqual(generateVapidKeys().privateKey, k.privateKey);
});

test('formatEnvLines uses the env names the server reads', () => {
  const out = formatEnvLines({ publicKey: 'PUB', privateKey: 'PRIV' }, 'mailto:a@b.c');
  assert.match(out, /^VAPID_PUBLIC_KEY="PUB"$/m);
  assert.match(out, /^VAPID_PRIVATE_KEY="PRIV"$/m);
  assert.match(out, /^VAPID_SUBJECT="mailto:a@b.c"$/m);
});
