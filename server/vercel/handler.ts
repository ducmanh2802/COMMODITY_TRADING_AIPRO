// Vercel serverless entry: the whole Express API runs in one Node function.
// - SQLite lives in /tmp (ephemeral: a cold instance starts empty and refills from free sources).
// - No timers (auto-sync / scheduler are off); data is refreshed lazily when a request arrives.
// - Only key-free or cheap sources are pulled here (Yahoo unofficial, FRED public CSV, EIA/USDA when keys exist);
//   Twelve Data / Alpha Vantage are skipped because every cold start would spend their small daily quotas.
import os from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { createHistorySeeder, type HistorySeeder, type HistorySeederDeps } from './historySeed.ts';

const TMP_ROOT = process.env.VERCEL ? '/tmp' : os.tmpdir();
process.env.MARKET_DB_PATH ||= path.join(TMP_ROOT, 'commodity-aipro', 'market.db');
process.env.AUTO_SYNC_ENABLED = 'false';
process.env.SCHEDULER_ENABLED = 'false';
process.env.YAHOO_ENABLED ||= 'true';
process.env.NODE_ENV ||= 'production';

/** Re-pull Yahoo at most this often per warm instance. */
export const YAHOO_REFRESH_MS = Number(process.env.SERVERLESS_YAHOO_REFRESH_MS ?? 15 * 60_000);
/** Requests wait at most this long for a refresh; slower refreshes finish on later requests. */
export const REFRESH_WAIT_MS = Number(process.env.SERVERLESS_REFRESH_WAIT_MS ?? 25_000);
const MACRO_REFRESH_MS = 6 * 60 * 60_000;

type YahooRunner = () => Promise<unknown>;
type SyncAll = (opts: { only: string[]; includePublicMacro: boolean }) => Promise<unknown>;

export interface LazyRefresher {
  ensureFresh(now?: number): Promise<void>;
  state(): { lastYahooAt: number; lastMacroAt: number; refreshing: boolean };
}

/** Lazy, single-flight refresh. Exported for tests (inject fake runners and clock). */
export function createLazyRefresher(deps: {
  runYahoo: YahooRunner | null;
  syncMacro: (() => Promise<unknown>) | null;
  waitMs?: number;
  yahooEveryMs?: number;
  macroEveryMs?: number;
  /** While true the Yahoo refresh is postponed (the cold-start seeder owns the 1 req/s Yahoo queue). */
  deferYahooWhile?: () => boolean;
  log?: (msg: string) => void;
}): LazyRefresher {
  let lastYahooAt = 0;
  let lastMacroAt = 0;
  let yahooInflight: Promise<void> | null = null;
  const waitMs = deps.waitMs ?? REFRESH_WAIT_MS;
  const yahooEvery = deps.yahooEveryMs ?? YAHOO_REFRESH_MS;
  const macroEvery = deps.macroEveryMs ?? MACRO_REFRESH_MS;
  const log = deps.log ?? (() => undefined);
  return {
    async ensureFresh(now = Date.now()) {
      if (deps.syncMacro && now - lastMacroAt >= macroEvery) {
        lastMacroAt = now; // fire-and-forget; never blocks a request
        void deps.syncMacro().catch((err: unknown) => log(`macro refresh failed: ${err instanceof Error ? err.message : String(err)}`));
      }
      if (!deps.runYahoo || now - lastYahooAt < yahooEvery) return;
      if (!yahooInflight && deps.deferYahooWhile?.()) return;
      if (!yahooInflight) {
        const run = deps.runYahoo;
        yahooInflight = (async () => {
          try {
            await run();
            lastYahooAt = Date.now();
          } catch (err) {
            log(`yahoo refresh failed: ${err instanceof Error ? err.message : String(err)}`);
            lastYahooAt = Date.now() - yahooEvery + 60_000; // retry in ~1 min, not on every request
          } finally {
            yahooInflight = null;
          }
        })();
      }
      const current = yahooInflight;
      await Promise.race([current, new Promise<void>((r) => setTimeout(r, waitMs).unref?.())]);
    },
    state: () => ({ lastYahooAt, lastMacroAt, refreshing: yahooInflight !== null }),
  };
}

interface BuiltApp {
  app: Express;
  refresher: LazyRefresher;
  seeder: HistorySeeder | null;
}
let appPromise: Promise<BuiltApp> | null = null;

/**
 * Ask the platform to keep the instance alive until `work` settles (Vercel request-context waitUntil, same hook as
 * @vercel/functions). Without it a fire-and-forget seed is frozen as soon as the response is sent. No-op elsewhere.
 */
export function keepAlive(work: Promise<unknown>, g: Record<symbol, unknown> = globalThis as unknown as Record<symbol, unknown>): boolean {
  try {
    const ctx = g[Symbol.for('@vercel/request-context')] as { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined } | undefined;
    const wu = ctx?.get?.()?.waitUntil;
    if (typeof wu !== 'function') return false;
    wu(work);
    return true;
  } catch {
    return false;
  }
}

/** Seeding runs only on Vercel, never under node:test (no network), and can be turned off with SERVERLESS_HISTORY_SEED=false. */
export function historySeedEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!env.VERCEL || env.NODE_TEST_CONTEXT) return false;
  if ((env.SERVERLESS_HISTORY_SEED ?? '').trim().toLowerCase() === 'false') return false;
  return (env.YAHOO_ENABLED ?? '').trim().toLowerCase() === 'true';
}

async function buildApp(): Promise<BuiltApp> {
  const { logger, errorSummary } = await import('../lib/logger.ts');
  try {
    const { FundamentalRepository } = await import('../storage/fundamentalRepository.ts');
    const { fundamentalStore } = await import('../services/fundamentalService.ts');
    fundamentalStore.attachPersistence(new FundamentalRepository());
  } catch (err) {
    logger.warn(`Fundamental persistence unavailable: ${errorSummary(err)}`);
  }
  const { createApiApp } = await import('../app.ts');
  const { MacroService } = await import('../macro/service.ts');
  const app = createApiApp({ macro: new MacroService(), schedulerStatus: () => ({ enabled: false, jobs: [] }) });
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Requested API endpoint does not exist.' });
  });
  const { providerRegistry } = await import('../providers/registry.ts');
  const syncAll = (providerRegistry as unknown as { syncAll?: SyncAll }).syncAll?.bind(providerRegistry) ?? null;
  const macroIds = ['FRED_MACRO', ...(process.env.EIA_API_KEY?.trim() ? ['EIA_ENERGY'] : []), ...(process.env.USDA_API_KEY?.trim() ? ['USDA_QUICKSTATS'] : [])];
  let seeder: HistorySeeder | null = null;
  const seedDeps = app.locals.historySeedDeps as Pick<HistorySeederDeps, 'listInstruments' | 'dailyBarCount' | 'seedOne'> | undefined;
  if (seedDeps && historySeedEnabled()) {
    const symbols = process.env.SERVERLESS_SEED_SYMBOLS?.split(',').filter((s) => s.trim());
    seeder = createHistorySeeder({
      ...seedDeps,
      enabled: () => historySeedEnabled(),
      symbols: symbols?.length ? symbols : undefined,
      log: (m) => logger.warn(`[serverless] ${m}`),
    });
    app.locals.historySeedState = () => seeder!.state();
  }
  const refresher = createLazyRefresher({
    deferYahooWhile: seeder ? () => seeder!.isSeeding() : undefined,
    runYahoo: typeof app.locals.runYahooHistory === 'function' ? () => app.locals.runYahooHistory() : null,
    syncMacro: syncAll ? () => syncAll({ only: macroIds, includePublicMacro: true }) : null,
    log: (m) => logger.warn(`[serverless] ${m}`),
  });
  logger.info(`[serverless] API ready (db ${process.env.MARKET_DB_PATH}).`);
  void seeder?.start(); // fire-and-forget; start() never rejects
  return { app, refresher, seeder };
}

function needsFreshData(req: Request): boolean {
  const url = req.url ?? '';
  if (req.method !== 'GET' || !url.startsWith('/api/')) return false;
  // Health / status probes must answer instantly (the UI uses /api/health to detect a missing backend).
  return !/^\/api\/(health|status|providers\/health)(\/|\?|$)/.test(url);
}

export default async function handler(req: Request, res: Response): Promise<void> {
  appPromise ??= buildApp().catch((err) => {
    appPromise = null;
    throw err;
  });
  const { app, refresher, seeder } = await appPromise;
  const seeding = seeder?.start(); // cheap no-op while in flight / inside the retry cooldown
  if (seeding && seeder?.isSeeding()) keepAlive(seeding);
  if (needsFreshData(req)) await refresher.ensureFresh();
  app(req, res);
}
