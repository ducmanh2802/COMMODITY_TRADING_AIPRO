// Vercel serverless entry: the whole Express API runs in one Node function.
// - SQLite lives in /tmp (ephemeral: a cold instance starts empty and refills from free sources).
// - No timers (auto-sync / scheduler are off); data is refreshed lazily when a request arrives.
// - Only key-free or cheap sources are pulled here (Yahoo unofficial, FRED public CSV, EIA/USDA when keys exist);
//   Twelve Data / Alpha Vantage are skipped because every cold start would spend their small daily quotas.
import os from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';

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

let appPromise: Promise<{ app: Express; refresher: LazyRefresher }> | null = null;

async function buildApp(): Promise<{ app: Express; refresher: LazyRefresher }> {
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
  const refresher = createLazyRefresher({
    runYahoo: typeof app.locals.runYahooHistory === 'function' ? () => app.locals.runYahooHistory() : null,
    syncMacro: syncAll ? () => syncAll({ only: macroIds, includePublicMacro: true }) : null,
    log: (m) => logger.warn(`[serverless] ${m}`),
  });
  logger.info(`[serverless] API ready (db ${process.env.MARKET_DB_PATH}).`);
  return { app, refresher };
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
  const { app, refresher } = await appPromise;
  if (needsFreshData(req)) await refresher.ensureFresh();
  app(req, res);
}
