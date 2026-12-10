import { useCallback, useEffect, useState } from 'react';
import type { TrendFilter } from './trendDirection';

export interface SyncedMarketFilters {
  trendFilter: TrendFilter;
  hasDataOnly: boolean;
}

export const MARKET_FILTER_STORAGE_KEY = 'commodity_market_filters_v1';
export const MARKET_FILTER_EVENT = 'commodity:market-filters-sync';

const DEFAULT_FILTERS: SyncedMarketFilters = {
  trendFilter: 'ALL',
  hasDataOnly: false,
};

function defaultSessionStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadSyncedMarketFilters(
  storage: Storage | undefined = defaultSessionStorage()
): SyncedMarketFilters {
  if (!storage) return DEFAULT_FILTERS;
  try {
    const raw = storage.getItem(MARKET_FILTER_STORAGE_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const parsed = JSON.parse(raw) as Partial<SyncedMarketFilters>;
    const trend =
      parsed.trendFilter === 'up' || parsed.trendFilter === 'down' || parsed.trendFilter === 'flat'
        ? parsed.trendFilter
        : 'ALL';
    return {
      trendFilter: trend,
      hasDataOnly: Boolean(parsed.hasDataOnly),
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

export function saveSyncedMarketFilters(
  next: SyncedMarketFilters,
  storage: Storage | undefined = defaultSessionStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(MARKET_FILTER_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(MARKET_FILTER_EVENT, { detail: next }));
    }
  } catch {
    // Ignore storage failures.
  }
}

export function useSyncedMarketFilters() {
  const [filters, setFilters] = useState<SyncedMarketFilters>(() => loadSyncedMarketFilters());

  useEffect(() => {
    const sync = () => setFilters(loadSyncedMarketFilters());
    window.addEventListener(MARKET_FILTER_EVENT, sync);
    return () => window.removeEventListener(MARKET_FILTER_EVENT, sync);
  }, []);

  const updateFilters = useCallback((updater: (prev: SyncedMarketFilters) => SyncedMarketFilters) => {
    setFilters((prev) => {
      const next = updater(prev);
      saveSyncedMarketFilters(next);
      return next;
    });
  }, []);

  const setTrendFilter = useCallback(
    (trendFilter: TrendFilter) => updateFilters((prev) => ({ ...prev, trendFilter })),
    [updateFilters]
  );

  const setHasDataOnly = useCallback(
    (hasDataOnly: boolean | ((prev: boolean) => boolean)) =>
      updateFilters((prev) => ({
        ...prev,
        hasDataOnly: typeof hasDataOnly === 'function' ? hasDataOnly(prev.hasDataOnly) : hasDataOnly,
      })),
    [updateFilters]
  );

  return {
    trendFilter: filters.trendFilter,
    hasDataOnly: filters.hasDataOnly,
    setTrendFilter,
    setHasDataOnly,
  };
}
