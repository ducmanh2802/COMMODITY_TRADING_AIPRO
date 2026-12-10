/**
 * B3 - scheduled automatic data sync (prices / macro stay fresh without clicking "Sync Feeds").
 *
 * - one timer per provider task, re-armed AFTER each run (no overlap, no drift)
 * - jittered, unref'd timers; failures never throw; exponential backoff after consecutive failures
 * - rolling-24h run cap per task protects free quotas (Alpha Vantage 25 calls/day, ...)
 * - tasks without credentials (or with the provider disabled) are skipped quietly, never faked
 * - clock / timers / randomness injectable: tests use a fake clock and fake providers, no network
 * - never writes data itself: a task only calls the existing sync paths (which write real provider data)
 */
import { logger } from '../lib/logger.ts';
import { sanitizeMessage } from '../lib/sanitizeMessage.ts';
import { sanitizeError } from '../scheduler/scheduler.ts';
import type { ProviderId } from '../../src/shared/types/market.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const MAX_TIMEOUT_MS = 2_147_000_000;

export type AutoSyncTaskId = 'YAHOO' | 'TWELVE_DATA' | 'ALPHA_VANTAGE' | 'EIA' | 'USDA';
export type AutoSyncStatus = 'SUCCESS' | 'FAILED' | 'SKIPPED_UNCONFIGURED' | 'SKIPPED_QUOTA';

export interface AutoSyncRunResult {
  /** SUCCESS = real data synced; FAILED = tried and failed (backoff); SKIPPED_UNCONFIGURED = nothing to do. */
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED_UNCONFIGURED' | 'SKIPPED_QUOTA';
  message?: string;
  /** Epoch ms: do not run this task again before (provider daily quota exhausted). Not a failure. */
  retryAtMs?: number;
}

export interface AutoSyncTask {
  id: AutoSyncTaskId;
  providerId: ProviderId;
  description: string;
  intervalMs: number;
  /** Max real runs in any rolling 24 h (free-quota guard). */
  maxRunsPerDay: number;
  /** False -> skipped quietly (no key / provider off). */
  enabled: () => boolean;
  run: () => Promise<AutoSyncRunResult>;
}

export interface AutoSyncTaskStatus {
  id: AutoSyncTaskId;
  providerId: ProviderId;
  description: string;
  intervalMinutes: number;
  maxRunsPerDay: number;
  running: boolean;
  lastAutoSyncAt: string | null;
  nextAutoSyncAt: string | null;
  lastResult: { status: AutoSyncStatus; message: string | null; at: string } | null;
  consecutiveFailures: number;
}

export interface AutoSyncTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface AutoSyncOptions {
  now?: () => number;
  timers?: AutoSyncTimers;
  random?: () => number;
  /** Extra random delay = random * intervalMs * jitterRatio. Default 0.1. */
  jitterRatio?: number;
  /** First run delay after start (plus jitter up to 30 s), staggered per task. Default 30 s. */
  startupDelayMs?: number;
  /** Per-run timeout; a hung run is abandoned and counted as failed. Default 10 min. */
  runTimeoutMs?: number;
  backoffBaseMs?: number;
  maxBackoffMs?: number;
  log?: (message: string) => void;
}

interface TaskState {
  task: AutoSyncTask;
  running: boolean;
  lastAutoSyncAt: number | null;
  nextAt: number | null;
  last: { status: AutoSyncStatus; message: string | null; at: number } | null;
  failures: number;
  retryAtMs: number;
  runStamps: number[];
  timer: unknown;
}

const realTimers: AutoSyncTimers = {
  setTimeout: (fn, ms) => {
    const h = setTimeout(fn, ms);
    h.unref?.();
    return h;
  },
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

/** Auto-sync is on unless AUTO_SYNC_ENABLED=false, and never inside node:test / NODE_ENV=test. */
export function isAutoSyncEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if ((env.AUTO_SYNC_ENABLED ?? 'true').trim().toLowerCase() === 'false') return false;
  if (env.NODE_ENV === 'test' || env.NODE_TEST_CONTEXT) return false;
  return true;
}

/** AUTO_SYNC_INTERVALS="YAHOO=15,TWELVE_DATA=90" (minutes). Invalid / unknown entries are ignored; min 1 minute. */
export function parseIntervalOverrides(raw: string | undefined): Partial<Record<AutoSyncTaskId, number>> {
  const out: Partial<Record<AutoSyncTaskId, number>> = {};
  if (!raw) return out;
  const known: AutoSyncTaskId[] = ['YAHOO', 'TWELVE_DATA', 'ALPHA_VANTAGE', 'EIA', 'USDA'];
  for (const part of raw.split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim());
    const id = known.find((x) => x === k?.toUpperCase());
    const minutes = Number(v);
    if (id && Number.isFinite(minutes) && minutes >= 1) out[id] = Math.floor(minutes) * MIN;
  }
  return out;
}

export class AutoSyncService {
  private readonly now: () => number;
  private readonly timers: AutoSyncTimers;
  private readonly random: () => number;
  private readonly jitterRatio: number;
  private readonly startupDelayMs: number;
  private readonly runTimeoutMs: number;
  private readonly backoffBaseMs: number;
  private readonly maxBackoffMs: number;
  private readonly log: (message: string) => void;
  private readonly states = new Map<AutoSyncTaskId, TaskState>();
  private started = false;

  constructor(tasks: AutoSyncTask[], options: AutoSyncOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.timers = options.timers ?? realTimers;
    this.random = options.random ?? Math.random;
    this.jitterRatio = options.jitterRatio ?? 0.1;
    this.startupDelayMs = options.startupDelayMs ?? 30_000;
    this.runTimeoutMs = options.runTimeoutMs ?? 10 * MIN;
    this.backoffBaseMs = options.backoffBaseMs ?? 5 * MIN;
    this.maxBackoffMs = options.maxBackoffMs ?? 2 * HOUR;
    this.log = options.log ?? ((m) => logger.warn(m));
    for (const task of tasks) {
      this.states.set(task.id, { task, running: false, lastAutoSyncAt: null, nextAt: null, last: null, failures: 0, retryAtMs: 0, runStamps: [], timer: null });
    }
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    let i = 0;
    for (const st of this.states.values()) {
      // Stagger first runs so providers do not all fire at once.
      this.arm(st, this.startupDelayMs * (1 + i) + this.random() * 30_000);
      i += 1;
    }
  }

  stop(): void {
    this.started = false;
    for (const st of this.states.values()) {
      if (st.timer !== null) this.timers.clearTimeout(st.timer);
      st.timer = null;
      st.nextAt = null;
    }
  }

  status(): { enabled: boolean; tasks: AutoSyncTaskStatus[] } {
    const iso = (n: number | null) => (n === null ? null : new Date(n).toISOString());
    return {
      enabled: this.started,
      tasks: [...this.states.values()].map((st) => ({
        id: st.task.id,
        providerId: st.task.providerId,
        description: st.task.description,
        intervalMinutes: Math.round(st.task.intervalMs / MIN),
        maxRunsPerDay: st.task.maxRunsPerDay,
        running: st.running,
        lastAutoSyncAt: iso(st.lastAutoSyncAt),
        nextAutoSyncAt: iso(st.nextAt),
        lastResult: st.last ? { status: st.last.status, message: st.last.message, at: new Date(st.last.at).toISOString() } : null,
        consecutiveFailures: st.failures,
      })),
    };
  }

  /** Health fields for one provider id (null when no auto-sync task is mapped to it). */
  healthFor(providerId: ProviderId): Pick<AutoSyncTaskStatus, 'lastAutoSyncAt' | 'nextAutoSyncAt' | 'lastResult'> | null {
    const t = this.status().tasks.find((x) => x.providerId === providerId);
    return t ? { lastAutoSyncAt: t.lastAutoSyncAt, nextAutoSyncAt: t.nextAutoSyncAt, lastResult: t.lastResult } : null;
  }

  /** Runs one task now unless it is already running. Never rejects. */
  async runTask(id: AutoSyncTaskId): Promise<void> {
    const st = this.states.get(id);
    if (!st || st.running) return; // no overlap
    st.running = true;
    const at = this.now();
    try {
      if (!safe(st.task.enabled)) {
        this.record(st, at, 'SKIPPED_UNCONFIGURED', 'Not configured (no API key / provider disabled).');
        return;
      }
      st.runStamps = st.runStamps.filter((t) => at - t < DAY);
      if (st.runStamps.length >= st.task.maxRunsPerDay) {
        this.record(st, at, 'SKIPPED_QUOTA', `Daily cap of ${st.task.maxRunsPerDay} auto-runs reached (free quota guard).`);
        return;
      }
      st.runStamps.push(at);
      st.lastAutoSyncAt = at;
      const res = await this.withTimeout(st.task.run());
      st.retryAtMs = res.status === 'SKIPPED_QUOTA' && res.retryAtMs ? res.retryAtMs : 0;
      if (res.status === 'FAILED') {
        this.fail(st, at, res.message ?? 'Sync failed.');
      } else {
        if (res.status === 'SUCCESS') st.failures = 0;
        this.record(st, at, res.status, res.message ?? null);
      }
    } catch (err) {
      this.fail(st, at, sanitizeError(err));
    } finally {
      st.running = false;
    }
  }

  private fail(st: TaskState, at: number, message: string): void {
    st.failures += 1;
    this.record(st, at, 'FAILED', message);
    try {
      this.log(`[auto-sync] ${st.task.id} failed (${st.failures}x): ${message}`);
    } catch {
      /* broken logger must not escape */
    }
  }

  private record(st: TaskState, at: number, status: AutoSyncStatus, message: string | null): void {
    st.last = { status, message: message === null ? null : sanitizeMessage(message), at };
  }

  private withTimeout(work: Promise<AutoSyncRunResult>): Promise<AutoSyncRunResult> {
    work.catch(() => {});
    return new Promise((resolve, reject) => {
      const h = this.timers.setTimeout(() => reject(new Error(`run timed out after ${this.runTimeoutMs} ms`)), Math.min(this.runTimeoutMs, MAX_TIMEOUT_MS));
      work.then(
        (r) => {
          this.timers.clearTimeout(h);
          resolve(r);
        },
        (e) => {
          this.timers.clearTimeout(h);
          reject(e);
        }
      );
    });
  }

  /** Delay to the next run: interval (or until the rolling cap frees a slot), backoff floor, plus jitter. */
  private nextDelay(st: TaskState): number {
    const t = st.task;
    let base = t.intervalMs;
    const recent = st.runStamps.filter((x) => this.now() - x < DAY);
    if (recent.length >= t.maxRunsPerDay) {
      base = Math.max(base, Math.min(...recent) + DAY - this.now());
    }
    const backoff = st.failures > 0 ? Math.min(this.backoffBaseMs * 2 ** (st.failures - 1), this.maxBackoffMs) : 0;
    const quotaWait = st.retryAtMs > this.now() ? st.retryAtMs - this.now() : 0;
    return Math.max(base, backoff, quotaWait) + this.random() * t.intervalMs * this.jitterRatio;
  }

  private arm(st: TaskState, delayMs: number): void {
    if (!this.started) return;
    const ms = Math.min(Math.max(0, delayMs), MAX_TIMEOUT_MS);
    st.nextAt = this.now() + ms;
    st.timer = this.timers.setTimeout(() => {
      st.timer = null;
      st.nextAt = null;
      void this.runTask(st.task.id).finally(() => this.arm(st, this.nextDelay(st)));
    }, ms);
  }
}

function safe(fn: () => boolean): boolean {
  try {
    return fn();
  } catch {
    return false;
  }
}

export interface AutoSyncDeps {
  /** providerRegistry.syncAll-compatible (called with `only`). */
  syncAll: (opts: { only: ProviderId[]; includePublicMacro?: boolean }) => Promise<{
    outcomes: Array<{ providerId: ProviderId; status: string; message: string; error?: string; quotaExhaustedUntil?: string }>;
  }>;
  runYahooHistory?: (() => Promise<{ enabled?: boolean; results: Array<{ status: string }> }>) | null;
  env?: Record<string, string | undefined>;
}

/** Default schedule (override with AUTO_SYNC_INTERVALS). */
export const DEFAULT_AUTO_SYNC_SCHEDULE: ReadonlyArray<{ id: AutoSyncTaskId; providerId: ProviderId; minutes: number; maxRunsPerDay: number }> = [
  { id: 'YAHOO', providerId: 'YAHOO_UNOFFICIAL', minutes: 30, maxRunsPerDay: 60 },
  { id: 'TWELVE_DATA', providerId: 'TWELVE_DATA', minutes: 60, maxRunsPerDay: 24 },
  { id: 'ALPHA_VANTAGE', providerId: 'ALPHA_VANTAGE', minutes: 8 * 60, maxRunsPerDay: 3 },
  { id: 'EIA', providerId: 'EIA_ENERGY', minutes: 12 * 60, maxRunsPerDay: 4 },
  { id: 'USDA', providerId: 'USDA_QUICKSTATS', minutes: 12 * 60, maxRunsPerDay: 4 },
];

export function buildAutoSyncTasks(deps: AutoSyncDeps): AutoSyncTask[] {
  const env = deps.env ?? process.env;
  const overrides = parseIntervalOverrides(env.AUTO_SYNC_INTERVALS);
  const has = (name: string) => !!env[name]?.trim();
  const enabledFor: Record<AutoSyncTaskId, () => boolean> = {
    YAHOO: () => (env.YAHOO_ENABLED ?? '').trim().toLowerCase() === 'true' && typeof deps.runYahooHistory === 'function',
    TWELVE_DATA: () => has('TWELVEDATA_API_KEY'),
    ALPHA_VANTAGE: () => has('ALPHAVANTAGE_API_KEY'),
    EIA: () => has('EIA_API_KEY'),
    USDA: () => has('USDA_API_KEY'),
  };
  const descriptions: Record<AutoSyncTaskId, string> = {
    YAHOO: 'Yahoo D1/H1 history incremental refresh (UNOFFICIAL, its own throttles)',
    TWELVE_DATA: 'Twelve Data spot candles (free plan: <= 8 credits/min)',
    ALPHA_VANTAGE: 'Alpha Vantage WTI/Brent/NatGas D1 (<= 3 calls per run, 25/day quota)',
    EIA: 'EIA energy inventories / spot',
    USDA: 'USDA NASS QuickStats',
  };
  const viaProviders = (providerId: ProviderId) => async (): Promise<AutoSyncRunResult> => {
    const res = await deps.syncAll({ only: [providerId], includePublicMacro: false });
    const o = res.outcomes.find((x) => x.providerId === providerId);
    if (!o || o.status === 'UNCONFIGURED') return { status: 'SKIPPED_UNCONFIGURED', message: o?.message };
    if (o.status === 'CONNECTED') return { status: 'SUCCESS', message: o.message };
    if (o.quotaExhaustedUntil) {
      return { status: 'SKIPPED_QUOTA', message: o.message, retryAtMs: Date.parse(o.quotaExhaustedUntil) + 60_000 };
    }
    return { status: 'FAILED', message: o.error ?? o.message };
  };
  return DEFAULT_AUTO_SYNC_SCHEDULE.map((d) => ({
    id: d.id,
    providerId: d.providerId,
    description: descriptions[d.id],
    intervalMs: overrides[d.id] ?? d.minutes * MIN,
    maxRunsPerDay: d.maxRunsPerDay,
    enabled: enabledFor[d.id],
    run:
      d.id === 'YAHOO'
        ? async (): Promise<AutoSyncRunResult> => {
            const r = await deps.runYahooHistory!();
            if (r.enabled === false) return { status: 'SKIPPED_UNCONFIGURED', message: 'Yahoo disabled or no repository.' };
            if (r.results.length > 0 && r.results.every((x) => x.status === 'FAILED' || x.status === 'UNAVAILABLE')) {
              return { status: 'FAILED', message: 'Yahoo: no instrument synced.' };
            }
            return { status: 'SUCCESS', message: `Yahoo: ${r.results.length} instrument(s) checked.` };
          }
        : viaProviders(d.providerId),
  }));
}
