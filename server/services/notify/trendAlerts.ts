/**
 * B4 - opt-in Web Push alert when the D1 trend label of a watched symbol changes between two closed daily bars.
 * Pure change detection + a job that reuses the existing push channel (ChannelStore / PushSender). Education only:
 * the text describes a state, it is not a recommendation.
 */
import type { TrendBoardRow } from '../../../src/shared/types/analysis.ts';
import type { TrendLabel } from '../../../src/shared/types/analysis.ts';
import type { ChannelStore } from './channelStore.ts';
import type { PushSender } from './channels.ts';

export type TrendAlertLang = 'vi' | 'en';
export const TREND_ALERT_URL = '/ky-thuat';
const PUSH_TITLE = 'Commodity Trading AI Pro';

const LABEL: Record<TrendAlertLang, Record<TrendLabel, string>> = {
  vi: { UP: 'Tăng', DOWN: 'Giảm', SIDEWAYS: 'Đi ngang' },
  en: { UP: 'Up', DOWN: 'Down', SIDEWAYS: 'Sideways' },
};

export interface TrendObservation {
  label: TrendLabel;
  /** Timestamp (ISO) of the last closed daily bar behind the label. */
  barTs: string;
  score: number;
  available: number;
}
export interface TrendState {
  label: TrendLabel;
  barTs: string;
  /** UTC day (YYYY-MM-DD) of the last alert sent for this symbol, or null. */
  alertDay: string | null;
}
export interface TrendDecision {
  alert: boolean;
  next: TrendState;
}

export const dayKey = (now: number): string => new Date(now).toISOString().slice(0, 10);

/**
 * First observation = silent baseline. The state only moves when a NEWER closed bar is seen (no intraday flapping,
 * a recompute on the same bar never alerts). At most one alert per symbol per UTC day.
 */
export function detectTrendChange(prev: TrendState | null, obs: TrendObservation, today: string): TrendDecision {
  if (!prev) return { alert: false, next: { label: obs.label, barTs: obs.barTs, alertDay: null } };
  if (!(Date.parse(obs.barTs) > Date.parse(prev.barTs))) return { alert: false, next: prev };
  const changed = obs.label !== prev.label;
  const alert = changed && prev.alertDay !== today;
  return { alert, next: { label: obs.label, barTs: obs.barTs, alertDay: alert ? today : prev.alertDay } };
}

export function trendAlertMessage(symbol: string, from: TrendLabel, to: TrendLabel, score: number, available: number, lang: TrendAlertLang): string {
  const l = LABEL[lang];
  return lang === 'en'
    ? `${symbol}: trend changed from ${l[from]} to ${l[to]} (score ${score}/${available}). This describes a state, it is not a recommendation.`
    : `${symbol}: xu hướng đổi từ ${l[from]} sang ${l[to]} (điểm ${score}/${available}). Đây là mô tả trạng thái, không phải khuyến nghị.`;
}

function observe(row: TrendBoardRow | undefined): TrendObservation | null {
  if (!row || !row.hasData || !row.vote || !row.lastTimestamp) return null;
  return { label: row.vote.label, barTs: row.lastTimestamp, score: row.vote.score, available: row.vote.availableRules };
}

export interface TrendAlertDeps {
  store: ChannelStore;
  push: PushSender | null;
  /** D1 trend board rows (cached upstream). */
  getRows: () => Promise<TrendBoardRow[]>;
  now?: () => number;
  log?: (line: string) => void;
}

/** Returns the number of push alerts sent. Subscriptions without the opt-in are never touched. */
export async function runTrendAlertCheck(d: TrendAlertDeps): Promise<number> {
  if (!d.push) return 0;
  const subs = d.store.listPushTrend();
  if (subs.length === 0) return 0;
  const today = dayKey((d.now ?? Date.now)());
  const bySymbol = new Map((await d.getRows()).map((r) => [r.symbol, r]));
  let sent = 0;
  for (const s of subs) {
    const sub = d.store.getPushSub(s.endpoint);
    if (!sub) continue;
    for (const symbol of s.symbols) {
      const obs = observe(bySymbol.get(symbol));
      if (!obs) continue;
      const prev = d.store.getTrendState(s.endpoint, symbol);
      const dec = detectTrendChange(prev, obs, today);
      if (dec.alert && prev) {
        const r = await d.push.send(sub, {
          title: PUSH_TITLE,
          body: trendAlertMessage(symbol, prev.label, obs.label, obs.score, obs.available, s.lang),
          url: TREND_ALERT_URL,
        });
        if (r === 'gone') {
          d.store.removePush(s.endpoint);
          d.log?.('push: expired subscription removed');
          break;
        }
        if (r === 'error') continue; // keep old state so the next run retries
        sent++;
      }
      if (dec.next !== prev) d.store.setTrendState(s.endpoint, symbol, dec.next);
    }
  }
  return sent;
}
