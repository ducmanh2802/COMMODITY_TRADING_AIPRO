import type { DataQualityStatus, SourceQualityLabel } from '../types/market';

/**
 * Single source of truth: which plain-language explanations (i18n keys, dict `dataflag`, prefix `dfx.`)
 * belong to a data-quality signal. Pure; no React. Texts live in src/i18n/dict/dataflag.ts.
 */
export const DATA_STATUS_IDS = ['CURRENT', 'DELAYED', 'HISTORICAL', 'STALE', 'UNAVAILABLE', 'INVALID'] as const satisfies readonly DataQualityStatus[];
export const SOURCE_QUALITY_IDS = ['OFFICIAL', 'LICENSED_VENDOR', 'UNOFFICIAL', 'USER_PROVIDED'] as const;
export const CONSISTENCY_FLAG_IDS = ['ROLL_MISMATCH'] as const;
/** Extra signals that are not an enum on the quote itself. */
export const EXTRA_FLAG_IDS = ['BENCHMARK', 'MONTHLY_AVERAGE', 'SPOT_VS_FUTURES', 'NOT_ROLL_ADJUSTED', 'DELAY'] as const;

export type FlagGroup = 'status' | 'source' | 'consistency' | 'extra';
export type DataFlagId = (typeof DATA_STATUS_IDS)[number] | (typeof SOURCE_QUALITY_IDS)[number] | (typeof CONSISTENCY_FLAG_IDS)[number] | (typeof EXTRA_FLAG_IDS)[number];

export interface FlagExplainItem {
  group: FlagGroup;
  id: string;
  /** i18n keys (vi + en in dict/dataflag.ts). */
  titleKey: string;
  bodyKey: string;
  params?: Record<string, number>;
}

export const flagTitleKey = (group: FlagGroup, id: string): string => `dfx.${group}.${id}.t`;
export const flagBodyKey = (group: FlagGroup, id: string): string => `dfx.${group}.${id}.d`;

/** Every (group, id) pair that must have a vi + en title and body. */
export function allFlagKeys(): FlagExplainItem[] {
  const out: FlagExplainItem[] = [];
  const push = (group: FlagGroup, ids: readonly string[]) => ids.forEach((id) => out.push({ group, id, titleKey: flagTitleKey(group, id), bodyKey: flagBodyKey(group, id) }));
  push('status', DATA_STATUS_IDS);
  push('source', SOURCE_QUALITY_IDS);
  push('consistency', CONSISTENCY_FLAG_IDS);
  push('extra', EXTRA_FLAG_IDS);
  return out;
}

export interface FlagInput {
  status?: string | null;
  sourceQuality?: string | null;
  consistencyFlag?: string | null;
  /** 'BENCHMARK' = reference series (spot or monthly average), never a futures quote. */
  kind?: string | null;
  delayMinutes?: number | null;
  /** True when the value is a monthly average (e.g. FRED monthly series stamped with a month). */
  monthly?: boolean;
  /** Continuous front-month series not adjusted at contract rolls. */
  rollUnadjusted?: boolean;
}

const item = (group: FlagGroup, id: string, params?: Record<string, number>): FlagExplainItem => ({
  group, id, titleKey: flagTitleKey(group, id), bodyKey: flagBodyKey(group, id), ...(params ? { params } : {}),
});

/** Ordered, de-duplicated explanation items for one data point. Unknown values degrade to nothing, never throw. */
export function explainDataFlags(input: FlagInput): FlagExplainItem[] {
  const out: FlagExplainItem[] = [];
  const isBench = input.kind === 'BENCHMARK';
  const status = (DATA_STATUS_IDS as readonly string[]).includes(input.status ?? '') ? (input.status as string) : 'UNAVAILABLE';
  out.push(item('status', status));
  if (isBench) out.push(item('extra', 'BENCHMARK'), item('extra', 'SPOT_VS_FUTURES'));
  if (input.monthly) out.push(item('extra', 'MONTHLY_AVERAGE'));
  if (status === 'DELAYED' && typeof input.delayMinutes === 'number' && input.delayMinutes > 0) out.push(item('extra', 'DELAY', { n: input.delayMinutes }));
  if (input.sourceQuality && (SOURCE_QUALITY_IDS as readonly string[]).includes(input.sourceQuality)) out.push(item('source', input.sourceQuality));
  if (input.consistencyFlag && (CONSISTENCY_FLAG_IDS as readonly string[]).includes(input.consistencyFlag)) out.push(item('consistency', input.consistencyFlag));
  if (input.rollUnadjusted) out.push(item('extra', 'NOT_ROLL_ADJUSTED'));
  return out;
}

/** True for a month-only stamp ("2026-10") or the first day of a month at midnight: how monthly series (e.g. FRED) are dated. */
export function isMonthStamp(ts: string | null | undefined): boolean {
  return !!ts && /^\d{4}-\d{2}(-01)?(T00:00:00(\.0+)?Z?)?$/.test(ts);
}

export type { SourceQualityLabel };
