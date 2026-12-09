/**
 * Scrubs text that may be echoed to clients (health/status payloads, per-row failure reasons):
 * credentials in query strings / headers, absolute filesystem paths, and over-long text.
 */
const SECRET_PARAM = /\b(api[_-]?key|apikey|key|token|secret|password|passwd|auth|access_token)=([^&\s"']+)/gi;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const WIN_PATH = /\b[A-Za-z]:[\\/][^\s"'<>|]*/g;
const POSIX_PATH = /(?<![\w:/.])\/(?:home|Users|var|etc|usr|opt|tmp|root|app|srv|mnt|data)\/[^\s"'<>|]*/g;

export function sanitizeMessage(input: unknown, maxLen = 300): string {
  const raw = typeof input === 'string' ? input : input instanceof Error ? input.message : '';
  const out = raw
    .replace(SECRET_PARAM, '$1=[redacted]')
    .replace(BEARER, '$1 [redacted]')
    .replace(WIN_PATH, '[path]')
    .replace(POSIX_PATH, '[path]');
  return out.length > maxLen ? `${out.slice(0, maxLen)}...` : out;
}
