/** Whether the data backend answers: ok, unreachable (network/gateway error) or static-deploy (HTML/404 for /api). */
export type BackendState = 'ok' | 'unreachable' | 'static-deploy';

/** Pure classification of a /api/health response (status, content-type, body start). */
export function classifyHealthResponse(status: number, contentType: string, bodyStart: string): BackendState {
  const body = bodyStart.trimStart();
  const html = contentType.includes('text/html') || body.startsWith('<');
  if (status === 502 || status === 503 || status === 504) return 'unreachable';
  if (status === 404) return 'static-deploy';
  if (html) return status >= 500 ? 'unreachable' : 'static-deploy';
  // Vite dev proxy answers 500 with plain text when the backend is down.
  if (status >= 500 && !contentType.includes('json')) return 'unreachable';
  return 'ok';
}

/** Probe GET /api/health. Never throws. */
export async function probeBackend(fetchFn: typeof fetch = fetch, signal?: AbortSignal): Promise<BackendState> {
  try {
    const res = await fetchFn('/api/health', { cache: 'no-store', signal });
    const text = await res.text();
    return classifyHealthResponse(res.status, res.headers.get('content-type') ?? '', text.slice(0, 64));
  } catch {
    return 'unreachable';
  }
}
