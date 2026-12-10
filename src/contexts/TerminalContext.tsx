import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { InstrumentDefinition, Timeframe, TradingStyle } from '../shared/types/instrument';
import type { DataQualityStatus, MarketQuote, MarketScope, ProviderHealth } from '../shared/types/market';
import type { FullDataHealthReport } from '../shared/types/dataHealth';
import type { AppModuleId, PhaseModuleDescriptor } from '../shared/types/risk';
import type { RoadmapPhase } from '../shared/architecture';
import { afterFirstPaint } from '../shared/utils/defer';
import { fetchJsonWithRetry, safeReadJson } from '../shared/utils/http';
import { probeBackend, type BackendState } from '../shared/utils/backendProbe';
import {
  HEALTH_POLL_INTERVAL_MS,
  hasHealthSnapshotChanged,
  startActiveHealthPoller,
} from '../shared/utils/healthPolling';
import { moduleForPath, pathForModule } from '../shared/utils/routes';
import {
  recordCommoditySearch,
  resolveSearchMatchSymbols,
} from '../shared/utils/commodityActivity';

/** Auto-refresh period for quotes (ms); paused while the tab is hidden. */
export const QUOTE_AUTO_REFRESH_MS = 20_000;
export { HEALTH_POLL_INTERVAL_MS };

export interface BackendHealthPayload {
  status: string;
  service: string;
  phase: number;
  timestampUtc: string;
  timezone: string;
  localTimeLabel: string;
  runtime: {
    nodeVersion: string;
    environment: string;
  };
  capabilities: {
    geminiServerKeyConfigured: boolean;
    firebaseConfigured: boolean;
    marketDataProvidersTotal: number;
    marketDataProvidersConnected: number;
    /** Optional (paid) providers that are not configured; excluded from the total. */
    marketDataProvidersOptionalUnconfigured?: number;
    marketDataLiveProvidersConnected?: number;
    marketDataHistoricalProvidersConnected?: number;
    marketDataOverallStatus: DataQualityStatus;
  };
}

export interface CandleDatasetSummary {
  symbol: string;
  exchange: string;
  timeframe: Timeframe;
  barCount: number;
  earliestTimestamp: string;
  latestTimestamp: string;
  importedAt: string;
  source: string;
  status: DataQualityStatus;
  warnings: string[];
}

export interface SyncOutcomeItem {
  providerId: string;
  providerName: string;
  status: string;
  candlesSynced: number;
  macroSynced: number;
  symbolsUpdated: string[];
  message: string;
  error?: string;
}

export interface SyncResultSummary {
  syncedAt: string;
  totalCandlesDatasetsAdded: number;
  totalMacroAdded: number;
  datasetsCount: number;
  macroRecordsCount: number;
  outcomes: SyncOutcomeItem[];
}

interface TerminalContextValue {
  activeModule: AppModuleId;
  setActiveModule: (module: AppModuleId) => void;
  selectedSymbol: string;
  setSelectedSymbol: (symbol: string) => void;
  marketScope: MarketScope;
  setMarketScope: (scope: MarketScope) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  timeframe: Timeframe;
  setTimeframe: (tf: Timeframe) => void;
  tradingStyle: TradingStyle;
  setTradingStyle: (style: TradingStyle) => void;
  health: BackendHealthPayload | null;
  providers: ProviderHealth[];
  instruments: InstrumentDefinition[];
  quotesBySymbol: Record<string, MarketQuote>;
  datasets: CandleDatasetSummary[];
  dataHealthReport: FullDataHealthReport | null;
  modules: PhaseModuleDescriptor[];
  roadmap: RoadmapPhase[];
  loading: boolean;
  syncing: boolean;
  lastSyncSummary: SyncResultSummary | null;
  loadError: string | null;
  /** Data backend reachability: 'unknown' until the first probe settles. */
  backendState: BackendState | 'unknown';
  /** Raw error from the last failed provider sync (null when none); render via toUserError. */
  syncError: unknown;
  /** Re-probe /api/health and reload data (banner retry button). */
  recheckBackend: () => Promise<void>;
  refreshBackendData: () => Promise<void>;
  /** Loads the (slow) full data-health report once; only the Data Health view needs it. */
  loadDataHealthReport: () => Promise<void>;
  /** Epoch ms of the last successful quotes response (null before the first). */
  lastUpdatedAt: number | null;
  refreshQuotes: () => Promise<void>;
  /** Epoch ms of the last successful `/api/health` response (null before the first). */
  lastHealthUpdatedAt: number | null;
  refreshHealth: () => Promise<void>;
  syncProviderFeeds: (options?: {
    symbol?: string;
    timeframe?: Timeframe;
    historicalRange?: '1y' | '2y' | '5y' | '10y';
    includePublicMacro?: boolean;
  }) => Promise<SyncResultSummary | null>;
  openInstrumentIn: (symbol: string, module: AppModuleId) => void;
}

const TerminalContext = createContext<TerminalContextValue | null>(null);

export function TerminalProvider({ children }: { children: React.ReactNode }) {
  const [activeModule, setActiveModuleState] = useState<AppModuleId>(() =>
    typeof window === 'undefined' ? 'today-hub' : moduleForPath(window.location.pathname),
  );
  // History-based routing: push a URL per module change; Back/Forward (popstate) restore it.
  const setActiveModule = useCallback((module: AppModuleId) => {
    setActiveModuleState(module);
    try {
      const path = pathForModule(module);
      if (window.location.pathname !== path) window.history.pushState(null, '', path + window.location.search);
    } catch { /* history unavailable */ }
  }, []);
  useEffect(() => {
    try {
      const path = pathForModule(moduleForPath(window.location.pathname));
      if (window.location.pathname !== path) window.history.replaceState(null, '', path + window.location.search);
    } catch { /* history unavailable */ }
    const onPop = () => setActiveModuleState(moduleForPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Focus primarily on Vietnam MXV commodities by default (Cà phê Robusta · ICE:RC / MXV:LRC)
  const [selectedSymbol, setSelectedSymbolState] = useState<string>('RC');
  const selectedSymbolRef = useRef(selectedSymbol);
  const [marketScope, setMarketScope] = useState<MarketScope>('MXV');
  const [searchQuery, setSearchQuery] = useState('');
  const [timeframe, setTimeframe] = useState<Timeframe>('D1');
  const [tradingStyle, setTradingStyle] = useState<TradingStyle>('SWING');
  const lastRecordedQueryRef = useRef('');

  const [health, setHealth] = useState<BackendHealthPayload | null>(null);
  const [providers, setProviders] = useState<ProviderHealth[]>([]);
  const [instruments, setInstruments] = useState<InstrumentDefinition[]>([]);
  const [quotesBySymbol, setQuotesBySymbol] = useState<Record<string, MarketQuote>>({});
  const [datasets, setDatasets] = useState<CandleDatasetSummary[]>([]);
  const [dataHealthReport, setDataHealthReport] = useState<FullDataHealthReport | null>(null);
  const [modules, setModules] = useState<PhaseModuleDescriptor[]>([]);
  const [roadmap, setRoadmap] = useState<RoadmapPhase[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncResultSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<unknown>(null);
  const [backendState, setBackendState] = useState<BackendState | 'unknown'>('unknown');
  const warmupPollsRef = useRef(0);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [lastHealthUpdatedAt, setLastHealthUpdatedAt] = useState<number | null>(null);
  const quotesInFlightRef = useRef(false);
  const healthInFlightRef = useRef(false);
  const healthRef = useRef<BackendHealthPayload | null>(null);
  const activeModuleRef = useRef<AppModuleId>(activeModule);
  activeModuleRef.current = activeModule;

  const healthReportWantedRef = useRef(false);
  const healthReportInFlightRef = useRef(false);

  const loadDataHealthReport = useCallback(async () => {
    healthReportWantedRef.current = true;
    if (healthReportInFlightRef.current) return;
    healthReportInFlightRef.current = true;
    try {
      const reportJson = await fetchJsonWithRetry<FullDataHealthReport>('/api/data/health-report', undefined, { retries: 0 });
      if (reportJson && Array.isArray(reportJson.commodities)) setDataHealthReport(reportJson);
    } catch {
      // Data Health view shows its placeholder; the next manual refresh retries.
    } finally {
      healthReportInFlightRef.current = false;
    }
  }, []);

  const refreshBackendData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      // Each endpoint is loaded independently so one failing endpoint does not
      // blank the whole terminal; failures are reported by path + HTTP status.
      const endpoints = [
        '/api/health',
        '/api/providers/health',
        '/api/instruments',
        '/api/market/quotes',
        '/api/market/datasets',
        // The slow full report is only fetched once the Data Health view asked for it (see loadDataHealthReport).
        ...(healthReportWantedRef.current ? (['/api/data/health-report'] as const) : []),
      ] as const;
      const failures: string[] = [];
      const results = await Promise.all(
        endpoints.map(async (path) => {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            return await fetchJsonWithRetry<any>(path);
          } catch (err) {
            failures.push(`${path} → ${err instanceof Error ? err.message : 'network error'}`);
            return null;
          }
        })
      );
      const [healthJson, provJson, instJson, quotesJson, dsJson, reportJson] = results as [
        BackendHealthPayload | null,
        { providers?: ProviderHealth[] } | null,
        { instruments?: InstrumentDefinition[] } | null,
        { quotes?: MarketQuote[] } | null,
        { datasets?: CandleDatasetSummary[] } | null,
        FullDataHealthReport | null,
      ];

      if (healthJson) {
        setBackendState('ok');
        healthRef.current = healthJson;
        setHealth(healthJson);
        setLastHealthUpdatedAt(Date.now());
      }
      if (!healthJson) setBackendState(await probeBackend());
      if (provJson) setProviders(provJson.providers ?? []);
      if (instJson) setInstruments(instJson.instruments ?? []);
      if (quotesJson) {
        const quoteMap: Record<string, MarketQuote> = {};
        for (const q of quotesJson.quotes ?? []) {
          quoteMap[q.symbol] = q;
        }
        setQuotesBySymbol(quoteMap);
        setLastUpdatedAt(Date.now());
      }
      if (dsJson) setDatasets(dsJson.datasets ?? []);
      if (reportJson && Array.isArray(reportJson.commodities)) setDataHealthReport(reportJson);
      if (failures.length > 0) {
        throw new Error(`Backend sync partially failed: ${failures.join('; ')}`);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to connect to backend API.');
    } finally {
      setLoading(false);
    }
  }, []);

  /** Quotes-only refresh (no loading flash); never overlaps with itself. */
  const refreshQuotes = useCallback(async () => {
    if (quotesInFlightRef.current) return;
    quotesInFlightRef.current = true;
    try {
      const json = await fetchJsonWithRetry<{ quotes?: MarketQuote[] }>('/api/market/quotes', undefined, { retries: 0 });
      const quoteMap: Record<string, MarketQuote> = {};
      for (const q of json?.quotes ?? []) quoteMap[q.symbol] = q;
      setQuotesBySymbol(quoteMap);
      setLastUpdatedAt(Date.now());
    } catch {
      // Keep the previous quotes; their own timestamps/status keep ageing honestly.
    } finally {
      quotesInFlightRef.current = false;
    }
  }, []);

  /**
   * Health-only poll (`/api/health`); runs every 60s while the app is active.
   * Silently syncs providers & detailed health report if capability status changed
   * or when the user is viewing Data Health.
   */
  const refreshHealth = useCallback(async () => {
    if (healthInFlightRef.current) return;
    healthInFlightRef.current = true;
    try {
      const nextHealth = await fetchJsonWithRetry<BackendHealthPayload>('/api/health', undefined, { retries: 1 });
      if (!nextHealth) return;
      setBackendState('ok');
      const prevHealth = healthRef.current;
      const changed = hasHealthSnapshotChanged(prevHealth, nextHealth);
      healthRef.current = nextHealth;
      setHealth(nextHealth);
      setLastHealthUpdatedAt(Date.now());

      if (changed || activeModuleRef.current === 'data-health') {
        const [provJson, reportJson] = await Promise.all([
          fetchJsonWithRetry<{ providers?: ProviderHealth[] }>('/api/providers/health', undefined, { retries: 0 }).catch(
            () => null
          ),
          healthReportWantedRef.current || activeModuleRef.current === 'data-health'
            ? fetchJsonWithRetry<FullDataHealthReport>('/api/data/health-report', undefined, { retries: 0 }).catch(
                () => null
              )
            : Promise.resolve(null),
        ]);
        if (provJson) setProviders(provJson.providers ?? []);
        if (reportJson && Array.isArray(reportJson.commodities)) setDataHealthReport(reportJson);
      }
    } catch {
      // Keep the previous health snapshot on transient background poll failure; only re-classify reachability.
      setBackendState(await probeBackend());
    } finally {
      healthInFlightRef.current = false;
    }
  }, []);

  const recheckBackend = useCallback(async () => {
    setBackendState(await probeBackend());
    await refreshBackendData();
  }, [refreshBackendData]);

  const syncProviderFeeds = useCallback(
    async (options?: {
      symbol?: string;
      timeframe?: Timeframe;
      historicalRange?: '1y' | '2y' | '5y' | '10y';
      includePublicMacro?: boolean;
    }): Promise<SyncResultSummary | null> => {
      setSyncing(true);
      setLoadError(null);
      setSyncError(null);
      try {
        const res = await fetch('/api/providers/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: options?.symbol,
            timeframe: options?.timeframe ?? timeframe,
            historicalRange: options?.historicalRange,
            includePublicMacro: options?.includePublicMacro ?? true,
          }),
        });
        const json = await safeReadJson<SyncResultSummary>(res);
        setLastSyncSummary(json);
        await refreshBackendData();
        return json;
      } catch (err) {
        setSyncError(err);
        setLoadError(err instanceof Error ? err.message : 'Provider synchronization error.');
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [refreshBackendData, timeframe]
  );

  // The very first load is deferred until after first paint (LCP); later changes (e.g. timeframe) load at once.
  const firstLoadDoneRef = useRef(false);
  useEffect(() => {
    if (firstLoadDoneRef.current) {
      void refreshBackendData();
      return;
    }
    return afterFirstPaint(() => {
      firstLoadDoneRef.current = true;
      void refreshBackendData();
    });
  }, [refreshBackendData]);

  // Module/roadmap descriptors are not needed for first paint: fetch once, well after the first screen settles.
  useEffect(
    () =>
      afterFirstPaint(() => {
        void fetchJsonWithRetry<{ modules?: PhaseModuleDescriptor[]; roadmap?: RoadmapPhase[] }>('/api/architecture', undefined, { retries: 0 })
          .then((archJson) => {
            if (!archJson) return;
            setModules(archJson.modules ?? []);
            setRoadmap(archJson.roadmap ?? []);
          })
          .catch(() => undefined);
      }, 8_000),
    []
  );

  // When Yahoo delayed feeds are enabled, the polite 1 req/s background queue and 10y warm-up fill
  // quotes/datasets over ~16s after cold start. Poll up to 5 times cleanly so live-delayed prices
  // appear automatically without manual reload or endless polling.
  useEffect(() => {
    const yahooConnected = providers.some(
      (p) => p.providerId === 'YAHOO_UNOFFICIAL' && p.connectionState === 'CONNECTED'
    );
    if (!yahooConnected) return;
    const populatedQuotes = Object.values(quotesBySymbol).filter((q) => q.price !== null).length;
    if ((populatedQuotes >= 15 && datasets.length >= 15) || warmupPollsRef.current >= 5) return;

    const delayMs = warmupPollsRef.current === 0 ? 2_500 : 4_000;
    const timer = window.setTimeout(() => {
      warmupPollsRef.current += 1;
      void refreshBackendData();
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [providers, quotesBySymbol, datasets.length, refreshBackendData]);

  // Periodic quote refresh; skipped while the document is hidden, catches up on becoming visible.
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshQuotes();
    };
    const onVisible = () => {
      if (!document.hidden) void refreshQuotes();
    };
    const id = window.setInterval(tick, QUOTE_AUTO_REFRESH_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshQuotes]);

  // Periodic `/api/health` polling every 60s when the app is active (visible); catches up on resume.
  useEffect(() => {
    return startActiveHealthPoller({
      intervalMs: HEALTH_POLL_INTERVAL_MS,
      onPoll: refreshHealth,
    });
  }, [refreshHealth]);

  // Side effect (search history) stays outside the state updater: updaters must be pure and run twice in StrictMode.
  const setSelectedSymbol = useCallback((symbol: string) => {
    if (symbol && symbol !== selectedSymbolRef.current) {
      recordCommoditySearch(symbol);
    }
    selectedSymbolRef.current = symbol;
    setSelectedSymbolState(symbol);
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2 || instruments.length === 0) return;
    const timer = window.setTimeout(() => {
      if (lastRecordedQueryRef.current === trimmed.toLowerCase()) return;
      const matches = resolveSearchMatchSymbols(trimmed, instruments);
      if (matches.length > 0) {
        lastRecordedQueryRef.current = trimmed.toLowerCase();
        for (const sym of matches) {
          recordCommoditySearch(sym);
        }
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [searchQuery, instruments]);

  const openInstrumentIn = useCallback((symbol: string, module: AppModuleId) => {
    if (symbol) {
      recordCommoditySearch(symbol);
    }
    selectedSymbolRef.current = symbol;
    setSelectedSymbolState(symbol);
    setActiveModule(module);
  }, []);

  return (
    <TerminalContext.Provider
      value={{
        activeModule,
        setActiveModule,
        selectedSymbol,
        setSelectedSymbol,
        marketScope,
        setMarketScope,
        searchQuery,
        setSearchQuery,
        timeframe,
        setTimeframe,
        tradingStyle,
        setTradingStyle,
        health,
        providers,
        instruments,
        quotesBySymbol,
        datasets,
        dataHealthReport,
        modules,
        roadmap,
        loading,
        syncing,
        lastSyncSummary,
        loadError,
        backendState,
        syncError,
        recheckBackend,
        refreshBackendData,
        loadDataHealthReport,
        lastUpdatedAt,
        refreshQuotes,
        lastHealthUpdatedAt,
        refreshHealth,
        syncProviderFeeds,
        openInstrumentIn,
      }}
    >
      {children}
    </TerminalContext.Provider>
  );
}

export function useTerminal(): TerminalContextValue {
  const ctx = useContext(TerminalContext);
  if (!ctx) {
    throw new Error('useTerminal must be used inside TerminalProvider');
  }
  return ctx;
}
