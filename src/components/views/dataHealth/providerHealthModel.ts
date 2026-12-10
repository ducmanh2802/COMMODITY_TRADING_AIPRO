/**
 * Pure helpers for the beginner "Tình trạng nguồn dữ liệu" section. No React, no i18n lookups:
 * functions return i18n keys + params so they are unit-testable.
 */
import type { CandleDatasetSummary } from '../../../contexts/TerminalContext';
import type { CommodityDataHealthRow } from '../../../shared/types/dataHealth';
import type { ProviderHealth } from '../../../shared/types/market';

/** GET /api/providers/health row: ProviderHealth plus per-provider auto-sync status (null when no schedule). */
export type ProviderHealthRow = ProviderHealth & {
  lastAutoSyncAt?: string | null;
  nextAutoSyncAt?: string | null;
  lastResult?: { status: 'SUCCESS' | 'FAILED' | 'SKIPPED_UNCONFIGURED' | 'SKIPPED_QUOTA'; message: string | null; at: string } | null;
};

export type ProviderUiStatus = 'RUNNING' | 'ERROR' | 'UNCONFIGURED' | 'PAUSED';

const QUOTA_RE = /\b429\b|credit|quota|rate.?limit|too many requests|daily cap|hạn mức|call frequency/i;
const NO_KEY_RE = /not set|no api key|missing (api )?key|not configured|chưa có khóa|api[_ ]key.*(required|missing)|no-key.*disabled/i;

/** Map a provider's raw health to one of 4 beginner-facing states. */
export function providerUiStatus(p: Pick<ProviderHealthRow, 'connectionState' | 'credentialsConfigured' | 'message' | 'lastError' | 'lastResult'>): ProviderUiStatus {
  const last = p.lastResult ?? null;
  if (last?.status === 'SKIPPED_QUOTA') return 'PAUSED';
  if (last?.status === 'SKIPPED_UNCONFIGURED') return 'UNCONFIGURED';
  if (p.connectionState === 'UNCONFIGURED') return 'UNCONFIGURED';
  const text = `${p.lastError ?? ''} ${last?.status === 'FAILED' ? (last.message ?? '') : ''}`;
  const failing = p.connectionState === 'ERROR' || p.connectionState === 'UNAVAILABLE' || last?.status === 'FAILED';
  if (failing && QUOTA_RE.test(`${text} ${p.message ?? ''}`)) return 'PAUSED';
  if (failing) return !p.credentialsConfigured && p.connectionState === 'UNAVAILABLE' ? 'UNCONFIGURED' : 'ERROR';
  return 'RUNNING';
}

export interface MsgTranslation {
  key: string;
  params?: Record<string, string | number>;
}

/** Translate a known English server message into a plain-Vietnamese i18n key; null when unknown (UI shows raw text in details). */
export function translateProviderMessage(raw: string | null | undefined): MsgTranslation | null {
  const m = (raw ?? '').trim();
  if (!m) return null;
  if (/premium endpoint/i.test(m)) return { key: 'dh2.msg.fmpPremium' };
  if (/grow or venture|available starting with|upgrading/i.test(m))return { key: 'dh2.msg.tdPlan' };
  if (/credits?/i.test(m)) {
    const lim = /limit being (\d+)/i.exec(m);
    return lim ? { key: 'dh2.msg.tdCreditN', params: { n: Number(lim[1]) } } : { key: 'dh2.msg.tdCredit' };
  }
  const cap = /daily cap of (\d+)/i.exec(m);
  if (cap) return { key: 'dh2.msg.dailyCap', params: { n: Number(cap[1]) } };
  if (NO_KEY_RE.test(m)) return { key: 'dh2.msg.noKey' };
  if (/timed out/i.test(m)) return { key: 'dh2.msg.timeout' };
  if (/\b(429)\b|rate.?limit|too many requests|quota/i.test(m)) return { key: 'dh2.msg.rate' };
  if (/\b5\d\d\b|upstream|bad gateway|service unavailable|internal server error/i.test(m)) return { key: 'dh2.msg.upstream' };
  if (/no new bars/i.test(m)) return { key: 'dh2.msg.noNew' };
  return null;
}

export interface RelTime {
  key: 'dh2.rel.now' | 'dh2.rel.agoMin' | 'dh2.rel.agoHour' | 'dh2.rel.agoDay' | 'dh2.rel.inMin' | 'dh2.rel.inHour' | 'dh2.rel.inDay';
  n: number;
}

/** Relative time ("5 phút trước" / "sau 2 giờ"); null for missing or invalid input. */
export function relativeTime(iso: string | null | undefined, nowMs: number): RelTime | null {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return null;
  const diff = at - nowMs;
  const abs = Math.abs(diff);
  if (abs < 60_000) return { key: 'dh2.rel.now', n: 0 };
  const future = diff > 0;
  if (abs < 3_600_000) return { key: future ? 'dh2.rel.inMin' : 'dh2.rel.agoMin', n: Math.round(abs / 60_000) };
  if (abs < 86_400_000) return { key: future ? 'dh2.rel.inHour' : 'dh2.rel.agoHour', n: Math.round(abs / 3_600_000) };
  return { key: future ? 'dh2.rel.inDay' : 'dh2.rel.agoDay', n: Math.round(abs / 86_400_000) };
}

/** Candles stored whose `source` starts with the provider id (e.g. "FMP_COMMODITIES:GCUSD"). */
export function candlesStoredFor(datasets: Pick<CandleDatasetSummary, 'source' | 'barCount'>[], providerId: string): number {
  return datasets.reduce((n, d) => (d.source === providerId || d.source.startsWith(`${providerId}:`) ? n + d.barCount : n), 0);
}

/** Most recent of the provider's own last sync / last auto-sync, as ISO (or null). */
export function lastSyncIso(p: Pick<ProviderHealthRow, 'lastSuccessfulSyncAt' | 'lastAutoSyncAt'>): string | null {
  const c = [p.lastSuccessfulSyncAt, p.lastAutoSyncAt].filter((x): x is string => !!x && !Number.isNaN(new Date(x).getTime()));
  if (c.length === 0) return null;
  return c.reduce((a, b) => (new Date(a).getTime() >= new Date(b).getTime() ? a : b));
}

export interface HealthSummary {
  working: number;
  total: number;
  /** Optional (paid) sources not configured: shown separately, not counted in total. */
  optionalUnconfigured: number;
  newestPriceAt: string | null;
  unofficialSymbols: string[];
  monthlySymbols: string[];
}

type SummaryRow = Pick<CommodityDataHealthRow, 'symbol' | 'quoteSource' | 'quoteTimestamp' | 'dailyBars' | 'monthlyBars'>;

/** Top strip: sources working, newest price time, instruments that only have unofficial or monthly-only data. */
export function summarizeHealth(providers: Parameters<typeof providerUiStatus>[0][], rows: SummaryRow[]): HealthSummary {
  const working = providers.filter((p) => providerUiStatus(p) === 'RUNNING').length;
  const optionalUnconfigured = providers.filter((p) => providerUiStatus(p) === 'UNCONFIGURED').length;
  let newest: number | null = null;
  const unofficial: string[] = [];
  const monthly: string[] = [];
  for (const r of rows) {
    if (r.quoteTimestamp) {
      const ts = new Date(r.quoteTimestamp).getTime();
      if (!Number.isNaN(ts) && (newest === null || ts > newest)) newest = ts;
    }
    if (/yahoo/i.test(r.quoteSource)) unofficial.push(r.symbol);
    else if (r.dailyBars === 0 && r.monthlyBars > 0) monthly.push(r.symbol);
  }
  return {
    working,
    total: providers.length - optionalUnconfigured,
    optionalUnconfigured,
    newestPriceAt: newest === null ? null : new Date(newest).toISOString(),
    unofficialSymbols: unofficial,
    monthlySymbols: monthly,
  };
}
