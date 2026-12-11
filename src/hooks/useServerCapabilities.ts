import { useEffect, useState } from 'react';

export interface ServerCapabilities {
  /** false on the Vercel web build, where SQLite lives in /tmp and data is lost on cold start. */
  persistentStorage: boolean;
}

const DEFAULTS: ServerCapabilities = { persistentStorage: true };

let cached: ServerCapabilities | null = null;
let inflight: Promise<ServerCapabilities> | null = null;

function load(): Promise<ServerCapabilities> {
  if (cached) return Promise.resolve(cached);
  inflight ??= fetch('/api/status')
    .then((r) => (r.ok ? (r.json() as Promise<{ capabilities?: Partial<ServerCapabilities> }>) : null))
    .then((b) => {
      if (!b) return DEFAULTS; // failed status call: do not cache a guess, the next mount retries
      cached = { persistentStorage: b.capabilities?.persistentStorage !== false };
      return cached;
    })
    .catch(() => DEFAULTS)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Defaults to "everything available" while loading or on error so local dev never flickers to hidden. */
export function useServerCapabilities(): ServerCapabilities {
  const [caps, setCaps] = useState<ServerCapabilities>(cached ?? DEFAULTS);
  useEffect(() => {
    if (cached) return;
    let alive = true;
    void load().then((c) => alive && setCaps(c));
    return () => {
      alive = false;
    };
  }, []);
  return caps;
}
