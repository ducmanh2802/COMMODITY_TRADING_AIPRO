/**
 * Generates a VAPID key pair for Web Push and PRINTS the .env lines. Writes no file.
 * Usage: npx tsx scripts/gen-vapid.ts
 * Keys are P-256 (prime256v1), base64url without padding: public = 65-byte uncompressed point, private = 32 bytes.
 */
import { createECDH } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export function generateVapidKeys(): VapidKeys {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: ecdh.getPrivateKey().toString('base64url'),
  };
}

export function formatEnvLines(keys: VapidKeys, subject = 'mailto:you@example.com'): string {
  return [
    `VAPID_PUBLIC_KEY="${keys.publicKey}"`,
    `VAPID_PRIVATE_KEY="${keys.privateKey}"`,
    `VAPID_SUBJECT="${subject}"`,
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('# Dán 3 dòng sau vào file .env, đổi VAPID_SUBJECT thành email của bạn, rồi khởi động lại server:\n');
  console.log(formatEnvLines(generateVapidKeys()));
  console.log('\n# LƯU Ý: VAPID_PRIVATE_KEY là bí mật, không chia sẻ và không commit vào git.');
  console.log('# Script này không ghi file nào; chạy lại sẽ ra khóa mới (khóa mới làm đăng ký push cũ mất hiệu lực).');
}
