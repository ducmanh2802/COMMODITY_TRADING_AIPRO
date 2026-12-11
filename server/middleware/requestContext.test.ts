import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CSP_REPORT_ONLY, securityHeadersMiddleware } from './requestContext.ts';

function run(): Record<string, string> {
  const headers: Record<string, string> = {};
  const res = { setHeader: (k: string, v: string) => void (headers[k] = v) };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  securityHeadersMiddleware({} as any, res as any, () => undefined);
  return headers;
}

test('security headers: nosniff, framing, referrer, report-only CSP', () => {
  const h = run();
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(h['X-Frame-Options'], 'SAMEORIGIN');
  assert.match(h['Content-Security-Policy'], /frame-ancestors 'self'/);
  assert.equal(h['Content-Security-Policy-Report-Only'], CSP_REPORT_ONLY);
  assert.match(CSP_REPORT_ONLY, /object-src 'none'/);
  assert.doesNotMatch(CSP_REPORT_ONLY, /\*(?=[ ;]|$)/); // no bare wildcard source
  assert.ok(h['Referrer-Policy']);
});

test('vercel-build.mjs repeats the same report-only CSP for static files', () => {
  const src = readFileSync(new URL('../../scripts/vercel-build.mjs', import.meta.url), 'utf8');
  for (const directive of CSP_REPORT_ONLY.split('; ')) assert.ok(src.includes(`"${directive}"`), directive);
});
