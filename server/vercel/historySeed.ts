// Cold-start seeding of daily history on Vercel (SQLite in /tmp starts empty on every cold instance).
// Fire-and-forget, one in-flight run per instance, small concurrency, hard time budget.
// Only real provider data is stored (via the existing Yahoo history sync); nothing is fabricated.

/** Default watchlist symbols seeded first (Yahoo-supported continuous futures). Override: SERVERLESS_SEED_SYMBOLS=ZS,ZC,... */
export const DEFAULT_SEED_SYMBOLS = ['ZS', 'ZC', 'KC', 'RC', 'GC', 'CL', 'HG', 'SB'];

export interface SeedInstrument {
  id: string;
  exchangeSymbol: string;
}

export type SeedOutcome = 'seeded' | 'unavailable' | 'disabled';

export interface HistorySeedState {
  status: 'idle' | 'seeding' | 'done' | 'skipped';
  /** Symbols still to load (empty when not seeding). */
  pending: string[];
  /** Symbols whose daily history was loaded in this instance. */
  seeded: string[];
  /** Symbols that returned no data or failed (shown honestly, never faked). */
  failed: string[];
  startedAt: number | null;
  finishedAt: number | null;
}

export interface HistorySeeder {
  /** Idempotent: returns the in-flight run if any. Never rejects. */
  start(now?: number): Promise<void>;
  state(): HistorySeedState;
  isSeeding(): boolean;
}

export interface HistorySeederDeps {
  enabled: () => boolean;
  listInstruments: () => Promise<SeedInstrument[]>;
  /** Number of stored daily bars for the instrument (any series). */
  dailyBarCount: (inst: SeedInstrument) => Promise<number>;
  seedOne: (inst: SeedInstrument) => Promise<SeedOutcome>;
  symbols?: string[];
  /** A symbol with fewer stored bars than this is "empty or nearly so". */
  minBars?: number;
  concurrency?: number;
  /** No new symbol is started after this; the run stops waiting at this point. */
  budgetMs?: number;
  /** After a finished run, do not re-check before this much time has passed. */
  retryAfterMs?: number;
  log?: (msg: string) => void;
  clock?: () => number;
}

export function createHistorySeeder(deps: HistorySeederDeps): HistorySeeder {
  const minBars = deps.minBars ?? 60;
  const concurrency = Math.max(1, deps.concurrency ?? 2);
  const budgetMs = deps.budgetMs ?? 40_000;
  const retryAfterMs = deps.retryAfterMs ?? 5 * 60_000;
  const log = deps.log ?? (() => undefined);
  const clock = deps.clock ?? Date.now;
  const wanted = (deps.symbols ?? DEFAULT_SEED_SYMBOLS).map((s) => s.trim().toUpperCase()).filter(Boolean);

  let inflight: Promise<void> | null = null;
  let lastFinishedAt = 0;
  let st: HistorySeedState = { status: 'idle', pending: [], seeded: [], failed: [], startedAt: null, finishedAt: null };

  async function run(): Promise<void> {
    try {
      const all = await deps.listInstruments();
      const targets = wanted
        .map((sym) => all.find((i) => i.exchangeSymbol.toUpperCase() === sym))
        .filter((i): i is SeedInstrument => Boolean(i));
      const sparse: SeedInstrument[] = [];
      for (const inst of targets) {
        if ((await deps.dailyBarCount(inst)) < minBars) sparse.push(inst);
      }
      if (sparse.length === 0) {
        st = { ...st, status: 'skipped', pending: [], finishedAt: clock() };
        return;
      }
      const queue = [...sparse];
      st = { status: 'seeding', pending: queue.map((i) => i.exchangeSymbol), seeded: [], failed: [], startedAt: clock(), finishedAt: null };
      const deadline = clock() + budgetMs;
      let disabled = false;
      let finished = false;
      const settle = (sym: string, bucket: 'seeded' | 'failed') => {
        if (finished) return; // late result after the budget expired
        st ={ ...st, pending: st.pending.filter((s) => s !== sym), [bucket]: [...st[bucket], sym] };
      };
      const worker = async () => {
        for (;;) {
          if (disabled || clock() >= deadline) return;
          const inst = queue.shift();
          if (!inst) return;
          try {
            const out = await deps.seedOne(inst);
            if (out === 'disabled') disabled = true;
            else settle(inst.exchangeSymbol, out === 'seeded' ? 'seeded' : 'failed');
          } catch (err) {
            log(`history seed ${inst.exchangeSymbol} failed: ${err instanceof Error ? err.message : String(err)}`);
            settle(inst.exchangeSymbol, 'failed');
          }
        }
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, budgetMs);
        timer.unref?.();
      });
      await Promise.race([Promise.all(Array.from({ length: concurrency }, worker)), timeout]);
      if (timer) clearTimeout(timer);
      finished = true;
      // Anything still pending ran out of budget: report as not loaded (honest), not as seeded.
      st = {
        ...st,
        status: disabled && st.seeded.length === 0 ? 'skipped' : 'done',
        failed: [...st.failed, ...st.pending],
        pending: [],
        finishedAt: clock(),
      };
    } catch (err) {
      log(`history seed aborted: ${err instanceof Error ? err.message : String(err)}`);
      st = { ...st, status: 'done', pending: [], finishedAt: clock() };
    } finally {
      lastFinishedAt = clock();
    }
  }

  return {
    start(now = clock()) {
      if (inflight) return inflight;
      if (!deps.enabled()) return Promise.resolve();
      if (lastFinishedAt && now - lastFinishedAt < retryAfterMs) return Promise.resolve();
      if (st.status === 'idle') st = { ...st, status: 'seeding', startedAt: now }; // visible before the DB check finishes
      inflight = run()
        .catch((err: unknown) => log(`history seed error: ${err instanceof Error ? err.message : String(err)}`))
        .finally(() => {
          inflight = null;
        });
      return inflight;
    },
    state: () => st,
    isSeeding: () => inflight !== null,
  };
}
