import type { PriceLineSpec } from '../../components/views/charts/CandleChart';

export interface PendingChartOverlay {
  symbol: string;
  timeframe?: string;
  title: string;
  lines: PriceLineSpec[];
  createdAt: number;
}

export const CHART_OVERLAY_STORAGE_KEY = 'commodity_pending_chart_overlays_v1';
export const CHART_OVERLAY_EVENT = 'commodity:chart-overlays';

function defaultSessionStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

export function setPendingChartOverlays(
  payload: Omit<PendingChartOverlay, 'createdAt'>,
  storage: Storage | undefined = defaultSessionStorage()
): void {
  if (!storage || !payload.symbol || payload.lines.length === 0) return;
  try {
    const full: PendingChartOverlay = { ...payload, createdAt: Date.now() };
    storage.setItem(CHART_OVERLAY_STORAGE_KEY, JSON.stringify(full));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHART_OVERLAY_EVENT, { detail: full }));
    }
  } catch {
    // Ignore private-mode / quota errors.
  }
}

export function peekPendingChartOverlays(
  storage: Storage | undefined = defaultSessionStorage()
): PendingChartOverlay | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CHART_OVERLAY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingChartOverlay>;
    if (!parsed.symbol || !Array.isArray(parsed.lines) || parsed.lines.length === 0) {
      return null;
    }
    return parsed as PendingChartOverlay;
  } catch {
    return null;
  }
}

export function clearPendingChartOverlays(
  storage: Storage | undefined = defaultSessionStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(CHART_OVERLAY_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}
