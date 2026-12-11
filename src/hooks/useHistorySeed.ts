import { useEffect, useRef, useSyncExternalStore } from 'react';

export interface HistorySeedInfo {
  seeding: boolean;
  pending: string[];
}

const IDLE: HistorySeedInfo = { seeding: false, pending: [] };

export interface SeedStoreDeps {
  fetchStatus: () => Promise<{ historySeed?: { seeding?: boolean; pending?: string[] } } | null>;
  intervalMs?: number;
  isHidden?: () => boolean;
  setT?: (fn: () => void, ms: number) => unknown;
  clearT?: (id: unknown) => void;
}

/**
 * Shared poller: first subscriber triggers one fetch of /api/status; polls every intervalMs only while
 * `seeding` is true, listeners exist and the tab is visible. Absent/done/skipped/error => stops.
 */
export function createHistorySeedStore(deps: SeedStoreDeps) {
  const intervalMs = deps.intervalMs ?? 5000;
  const isHidden = deps.isHidden ?? (() => false);
  const setT = deps.setT ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = deps.clearT ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const listeners = new Set<() => void>();
  let state: HistorySeedInfo = IDLE;
  let loaded = false;
  let inflight = false;
  let timer: unknown = null;
  let failures = 0;

  const emit = () => listeners.forEach((l) => l());
  const stopTimer = () => {
    if (timer !== null) clearT(timer);
    timer = null;
  };

  async function refresh(): Promise<void> {
    if (inflight) return;
    inflight = true;
    let next: HistorySeedInfo = IDLE;
    let ok = true;
    try {
      const body = await deps.fetchStatus();
      if (body === null) ok = false; // non-2xx
      const hs = body?.historySeed;
      if (hs?.seeding === true) next = { seeding: true, pending: Array.isArray(hs.pending) ? hs.pending : [] };
    } catch {
      ok = false;
    }
    // A transient error while seeding must not look like "done" (that would fire the refetch and drop the note);
    // keep the last known state and retry, giving up after a few consecutive failures.
    failures = ok ? 0 : failures + 1;
    if (!ok && state.seeding && failures < 3) next = state;
    inflight = false;
    loaded = true;
    if (next.seeding !== state.seeding || next.pending.join() !== state.pending.join()) {
      state = next;
      emit();
    }
    schedule();
  }

  function schedule() {
    stopTimer();
    if (!state.seeding || listeners.size === 0 || isHidden()) return;
    timer = setT(() => {
      timer = null;
      if (isHidden()) return;
      void refresh();
    }, intervalMs);
  }

  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      if (!loaded) void refresh();
      else if (timer === null && !inflight) schedule();
      return () => {
        listeners.delete(fn);
        if (listeners.size === 0) stopTimer();
      };
    },
    /** Call when tab becomes visible again. */
    wake() {
      if (listeners.size > 0 && state.seeding && timer === null && !inflight) void refresh();
    },
  };
}

const store = createHistorySeedStore({
  fetchStatus: () => fetch('/api/status').then((r) => (r.ok ? r.json() : null)),
  isHidden: () => typeof document !== 'undefined' && document.hidden,
});

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) store.wake();
  });
}

/** Whether the server is still seeding daily history after a cold start (Vercel only; false elsewhere). */
export function useHistorySeed(): HistorySeedInfo {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, () => IDLE);
}

/** Calls onDone once when seeding flips from true to false (use to refetch). */
export function useHistorySeedDone(onDone: () => void): void {
  const { seeding } = useHistorySeed();
  const prev = useRef(seeding);
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => {
    if (prev.current && !seeding) cb.current();
    prev.current = seeding;
  }, [seeding]);
}
