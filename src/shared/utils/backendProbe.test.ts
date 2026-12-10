import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyHealthResponse, probeBackend } from './backendProbe';
import { NoBackendError, safeReadJson } from './http';
import { classifyError } from '../../components/common/friendlyError';

test('classifyHealthResponse: json 200 is ok', () => {
  assert.equal(classifyHealthResponse(200, 'application/json', '{"status":"OK"}'), 'ok');
});

test('classifyHealthResponse: HTML 200 or 404 is static deploy', () => {
  assert.equal(classifyHealthResponse(200, 'text/html', '<!doctype html>'), 'static-deploy');
  assert.equal(classifyHealthResponse(404, 'text/plain', 'The page could not be found'), 'static-deploy');
});

test('classifyHealthResponse: gateway errors are unreachable', () => {
  assert.equal(classifyHealthResponse(502, 'text/html', '<html>'), 'unreachable');
  assert.equal(classifyHealthResponse(500, 'text/plain', 'ECONNREFUSED'), 'unreachable');
});

test('probeBackend: network error is unreachable', async () => {
  const f = (async () => {
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch;
  assert.equal(await probeBackend(f), 'unreachable');
});

test('probeBackend: HTML fallback is static-deploy', async () => {
  const f = (async () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
  assert.equal(await probeBackend(f), 'static-deploy');
});

test('safeReadJson: HTML 404 and plain 404 throw NoBackendError, mapped to noBackend kind', async () => {
  const html = new Response('<html>404</html>', { status: 404, headers: { 'content-type': 'text/html' } });
  const plain = new Response('NOT_FOUND', { status: 404, headers: { 'content-type': 'text/plain' } });
  for (const r of [html, plain]) {
    await assert.rejects(
      () => safeReadJson(r),
      (err: unknown) => {
        assert.ok(err instanceof NoBackendError);
        assert.equal(classifyError(err, true), 'noBackend');
        return true;
      }
    );
  }
});
