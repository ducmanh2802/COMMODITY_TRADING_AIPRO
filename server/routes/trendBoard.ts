/**
 * GET /api/analysis/trend-board?timeframe=D1: the trend outlook (vote, base rates, +-1 sigma band, swings)
 * for every instrument with enough verified candles. Instruments without data are listed with a reason.
 * Served stale-while-revalidate per timeframe; `refresh=1` forces a recompute. Education only.
 */
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import type { InstrumentDefinition, Timeframe } from '../../src/shared/types/instrument.ts';
import type { TrendBoardResponse, TrendBoardRow } from '../../src/shared/types/analysis.ts';
import { analyzeTrendOutlook } from '../engines/trendOutlook.ts';
import { rollDatesForSeries } from '../engines/rollSchedule.ts';
import type { EngineCandleResult } from '../services/engineCandles.ts';
import { SwrCache } from '../services/swrCache.ts';
import { sanitizeMessage } from '../lib/sanitizeMessage.ts';

export const TREND_BOARD_TTL_MS = 5 * 60_000;
const CONCURRENCY = 4;
export const DEFAULT_TREND_BOARD_MIN_REFRESH_MS = 60_000;

/** Min ms between forced (`refresh=1`) recomputes per timeframe; env TREND_BOARD_MIN_REFRESH_MS, 0 disables. */
export function trendBoardMinRefreshMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.TREND_BOARD_MIN_REFRESH_MS;
  if (raw === undefined || raw.trim() === '') return DEFAULT_TREND_BOARD_MIN_REFRESH_MS;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_TREND_BOARD_MIN_REFRESH_MS;
}

export interface TrendBoardDeps {
  listInstruments: () => Promise<InstrumentDefinition[]>;
  loadCandles: (instrument: InstrumentDefinition, tf: Timeframe) => Promise<EngineCandleResult>;
  limiter?: RequestHandler;
  now?: () => number;
  /** Override of the forced-refresh minimum interval (ms). Default: env TREND_BOARD_MIN_REFRESH_MS or 60s. */
  minRefreshMs?: number;
}

const edge = (cond: number | null | undefined, base: number | null | undefined): number | null =>
  typeof cond === 'number' && typeof base === 'number' ? cond - base : null;

export async function buildTrendRow(
  instrument: InstrumentDefinition,
  tf: Timeframe,
  loadCandles: TrendBoardDeps['loadCandles']
): Promise<TrendBoardRow> {
  const base: TrendBoardRow = {
    symbol: instrument.exchangeSymbol,
    exchange: instrument.exchange,
    name: instrument.productName,
    timeframe: tf,
    hasData: false,
    reason: null,
    reasonCode: null,
    status: 'UNAVAILABLE',
    sourceQuality: null,
    source: null,
    rollUnadjusted: false,
    completeCandleCount: 0,
    lastClose: null,
    lastTimestamp: null,
    vote: null,
    baseRates: null,
    edgeH5: null,
    edgeH20: null,
    band20: null,
    swingHigh: null,
    swingLow: null,
  };
  try {
    const res = await loadCandles(instrument, tf);
    // D1: the headline vote uses the roll-gap-removed series when a probable gap is detected and applied.
    const rollDates =
      tf === 'D1' && res.candles.length >= 30
        ? rollDatesForSeries(instrument.id, res.candles[0].timestamp, res.candles[res.candles.length - 1].timestamp)
        : undefined;
    const outlook = analyzeTrendOutlook(res.candles, instrument.exchangeSymbol, instrument.exchange, tf, rollDates);
    const source = res.meta?.source ?? res.candles[0]?.source ?? null;
    const warnings = [...(res.meta?.warnings ?? []), ...(res.reason ? [res.reason] : [])].join(' ');
    if (!outlook.vote) {
      return {
        ...base,
        status: outlook.status,
        reason: outlook.reason ?? res.reason ?? 'Not enough verified candles for a trend outlook.',
        reasonCode: outlook.reasonCode ?? 'NO_INSTRUMENT_DATA',
        completeCandleCount: outlook.completeCandleCount,
        source,
      };
    }
    const br = outlook.baseRates;
    const band = outlook.expectedRange?.atrBands?.find((b) => b.horizon === 20) ?? null;
    return {
      ...base,
      hasData: true,
      status: outlook.status,
      sourceQuality: /unofficial|yahoo/i.test(`${warnings} ${source ?? ''}`) ? 'UNOFFICIAL' : null,
      source,
      rollUnadjusted: /roll|unadjusted/i.test(warnings),
      rollAdjusted: outlook.rollCheck?.headlineAdjusted === true,
      rawLabel: outlook.rollCheck?.headlineAdjusted ? (outlook.rollCheck.rawLabel ?? null) : null,
      completeCandleCount: outlook.completeCandleCount,
      lastClose: outlook.lastClose,
      lastTimestamp: outlook.lastTimestamp,
      vote: outlook.vote,
      baseRates: br,
      edgeH5: br ? edge(br.conditional.h5.pctUp, br.unconditional.h5.pctUp) : null,
      edgeH20: br ? edge(br.conditional.h20.pctUp, br.unconditional.h20.pctUp) : null,
      band20: band ? { low: band.sigma1Low, high: band.sigma1High } : null,
      swingHigh: outlook.keyLevels?.lastSwingHigh?.price ?? null,
      swingLow: outlook.keyLevels?.lastSwingLow?.price ?? null,
    };
  } catch (err) {
    return { ...base, reason: `DATA_UNAVAILABLE - ${sanitizeMessage(err) || 'load failed'}`, reasonCode: 'LOAD_FAILED' };
  }
}

export async function buildTrendBoard(deps: TrendBoardDeps, tf: Timeframe): Promise<Omit<TrendBoardResponse, 'asOf' | 'stale'>> {
  const instruments = (await deps.listInstruments()).filter((i) => i.enabled !== false);
  // One row per symbol (the master may hold several contract months of the same product).
  const seen = new Set<string>();
  const unique = instruments.filter((i) => (seen.has(i.exchangeSymbol) ? false : (seen.add(i.exchangeSymbol), true)));
  const rows: TrendBoardRow[] = new Array(unique.length);
  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      const i = next++;
      rows[i] = await buildTrendRow(unique[i], tf, deps.loadCandles);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, unique.length) }, worker));
  // Rows with data first (strongest trend score magnitude first), then the ones without.
  rows.sort((a, b) => {
    if (a.hasData !== b.hasData) return a.hasData ? -1 : 1;
    return Math.abs(b.vote?.score ?? 0) - Math.abs(a.vote?.score ?? 0) || a.symbol.localeCompare(b.symbol);
  });
  return { timeframe: tf, rows };
}

export function registerTrendBoardRoutes(app: Express, deps: TrendBoardDeps): void {
  const caches = new Map<Timeframe, SwrCache<Omit<TrendBoardResponse, 'asOf' | 'stale'>>>();
  const cacheFor = (tf: Timeframe) => {
    let c = caches.get(tf);
    if (!c) {
      c = new SwrCache({
        compute: () => buildTrendBoard(deps, tf),
        ttlMs: TREND_BOARD_TTL_MS,
        now: deps.now,
        timeoutMs: 120_000,
      });
      caches.set(tf, c);
    }
    return c;
  };
  const lastForced = new Map<Timeframe, number>();
  const clock = deps.now ?? Date.now;
  const query = z.object({
    timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1']).default('D1'),
    refresh: z.enum(['0', '1']).optional(),
  });
  const handlers: RequestHandler[] = [
    ...(deps.limiter ? [deps.limiter] : []),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = query.safeParse({ timeframe: req.query.timeframe ?? undefined, refresh: req.query.refresh ?? undefined });
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid timeframe.' });
          return;
        }
        const cache = cacheFor(parsed.data.timeframe);
        let refreshThrottled = false;
        if (parsed.data.refresh === '1') {
          const minMs = deps.minRefreshMs ?? trendBoardMinRefreshMs();
          const last = lastForced.get(parsed.data.timeframe);
          const t = clock();
          if (last !== undefined && t - last < minMs) {
            refreshThrottled = true;
          } else {
            lastForced.set(parsed.data.timeframe, t);
            await cache.refresh();
          }
        }
        const snap = await cache.get();
        if (!snap) {
          res.status(503).json({ error: 'TREND_BOARD_UNAVAILABLE', message: 'Trend board could not be computed.' });
          return;
        }
        res.json({ ...snap.value, asOf: snap.asOf, stale: snap.stale, ...(refreshThrottled ? { refreshThrottled: true } : {}) });
      } catch (err) {
        next(err);
      }
    },
  ];
  app.get('/api/analysis/trend-board', ...handlers);
}
