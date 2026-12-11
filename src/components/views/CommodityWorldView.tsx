import { ErrorNote } from '../common/ErrorNote';
import { toUserError, type UserError } from '../common/friendlyError';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, RefreshCw, Search } from 'lucide-react';
import { useTerminal } from '../../contexts/TerminalContext';
import { fmtDateTime, useI18n } from '../../i18n';
import {
  COMMODITY_GROUP_LABELS_VI,
  getCommodityVisual,
} from '../../shared/data/commodityVisuals';
import type {
  CommodityCycleSummary,
  CommodityGroupFilter,
  CycleMarketOverview,
} from '../../shared/types/cycle';
import type { Scorecard, ScorecardListResponse } from '../../shared/types/scorecard';
import { CommodityHeroImage } from '../common/CommodityHeroImage';
import { CyclePhaseBadge, getBottomScoreAccent } from '../common/CyclePhaseBadge';
import { DataStatusBadge } from '../common/DataStatusBadge';
import { MarketTrendBreadthBar } from '../common/MarketTrendBreadthBar';
import { TrendDirectionIcon } from '../common/TrendDirectionIcon';
import { TrendDirectionFilter } from '../common/TrendDirectionFilter';
import { fetchJsonWithRetry } from '../../shared/utils/http';
import { sortCommoditiesByPotential } from '../../shared/utils/commoditySort';
import {
  countTrendDirections,
  matchesTrendFilter,
  resolveInstrumentTrend,
} from '../../shared/utils/trendDirection';
import { classifyCommodityDataCoverage } from '../../shared/utils/dataCoverage';
import { useSyncedMarketFilters } from '../../shared/utils/marketFilterSync';

const GROUP_FILTERS: CommodityGroupFilter[] = [
  'ALL',
  'AGRICULTURE',
  'SOFT_COMMODITIES',
  'METALS',
  'ENERGY',
];

export function CommodityWorldView() {
  const { t, lang } = useI18n();
  const { openInstrumentIn, datasets, quotesBySymbol } = useTerminal();
  const pricedQuotesCount = useMemo(
    () => Object.values(quotesBySymbol).filter((q) => q?.price !== null).length,
    [quotesBySymbol]
  );
  const [overview, setOverview] = useState<CycleMarketOverview | null>(null);
  const [scorecardsById, setScorecardsById] = useState<Record<string, Scorecard>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UserError | null>(null);
  const [groupFilter, setGroupFilter] = useState<CommodityGroupFilter>('ALL');
  const [mxvOnly, setMxvOnly] = useState(false);
  const { trendFilter, setTrendFilter, hasDataOnly, setHasDataOnly } = useSyncedMarketFilters();
  const [query, setQuery] = useState('');

  const fetchWorld = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [cycleRes, scoreRes] = await Promise.allSettled([
        fetchJsonWithRetry<CycleMarketOverview>('/api/cycle/overview', { signal }),
        fetchJsonWithRetry<ScorecardListResponse>('/api/scorecard', { signal }),
      ]);
      if (signal?.aborted) return;
      if (scoreRes.status === 'fulfilled' && Array.isArray(scoreRes.value?.scorecards)) {
        const map: Record<string, Scorecard> = {};
        for (const sc of scoreRes.value.scorecards) {
          map[sc.instrumentId] = sc;
          map[sc.exchangeSymbol] = sc;
        }
        setScorecardsById(map);
      }
      if (cycleRes.status === 'rejected') {
        throw cycleRes.reason;
      }
      const json = cycleRes.value;
      // Empty/malformed payload (e.g. {}): normalise to an empty list, never crash.
      setOverview({ ...json, commodities: Array.isArray(json?.commodities) ? json.commodities : [] });
    } catch (err) {
      if (signal?.aborted) return;
      setError(toUserError(err, t('hc.cw.loadFail')));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetchWorld(controller.signal);
    return () => controller.abort();
  }, [datasets.length, pricedQuotesCount]);

  const baseFilteredItems = useMemo(() => {
    const items = overview?.commodities ?? [];
    const q = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (groupFilter !== 'ALL' && item.instrument.category !== groupFilter) return false;
      if (mxvOnly && !item.instrument.isMvxListed) return false;
      if (hasDataOnly && datasets.length > 0) {
        const cov = classifyCommodityDataCoverage(datasets, quotesBySymbol, item.instrument.exchangeSymbol);
        if (!cov.hasCandles) return false;
      }
      if (q) {
        const hay = [
          item.instrument.id,
          item.instrument.exchangeSymbol,
          item.instrument.productName,
          item.instrument.commodityProfile?.vietnameseName ?? '',
          item.instrument.mxvMapping?.mxvSymbol ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortCommoditiesByPotential(filtered);
  }, [overview, groupFilter, mxvOnly, hasDataOnly, datasets, quotesBySymbol, query]);

  const trendCounts = useMemo(
    () =>
      countTrendDirections(
        baseFilteredItems.map((item) => {
          const scorecard = scorecardsById[item.instrument.id] ?? scorecardsById[item.instrument.exchangeSymbol];
          return resolveInstrumentTrend({ scorecard, returns: item.returns }).direction;
        })
      ),
    [baseFilteredItems, scorecardsById]
  );

  const filteredItems = useMemo(() => {
    if (trendFilter === 'ALL') return baseFilteredItems;
    return baseFilteredItems.filter((item) => {
      const scorecard = scorecardsById[item.instrument.id] ?? scorecardsById[item.instrument.exchangeSymbol];
      const trend = resolveInstrumentTrend({ scorecard, returns: item.returns });
      return matchesTrendFilter(trend.direction, trendFilter);
    });
  }, [baseFilteredItems, scorecardsById, trendFilter]);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-[var(--text-strong)] tracking-tight text-balance">
            {t('hc.cw.title')}
          </h2>
          <details className="mt-1 text-xs text-[var(--muted)]">
            <summary className="cursor-pointer select-none text-[var(--accent)]">{t('hc.cw.explainSummary')}</summary>
            <p className="mt-1 max-w-prose">
              {t('hc.cw.explain', { n: overview?.commodities.length ?? 21 })}
            </p>
          </details>
          {overview?.generatedAt && (
            <p className="mt-1 text-xs text-[var(--muted)]" data-testid="world-generated-at">{t('hc.cw.generatedAt', { time: fmtDateTime(overview.generatedAt) })}</p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void fetchWorld()}
          disabled={loading}
          title={t('hc.cw.refresh')}
          aria-label={t('hc.cw.refresh')}
          className="inline-flex items-center px-3 py-2 bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] rounded-md text-xs font-medium text-[var(--text)] whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {/* Filter Toolbar */}
      <section
        aria-label={t('hc.cw.filterLabel')}
        className="bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 flex flex-col gap-3"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--bg)] border border-[var(--border)] rounded-md">
            {GROUP_FILTERS.map((group) => {
              const active = groupFilter === group;
              return (
                <button
                  key={group}
                  type="button"
                  onClick={() => setGroupFilter(group)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  {group === 'ALL' ? t('hc.cw.all', { n: overview?.commodities.length ?? 21 }) : COMMODITY_GROUP_LABELS_VI[group]}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--faint)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('hc.cw.searchPlaceholder')}
                aria-label={t('hc.cw.searchLabel')}
                className="w-full sm:w-64 pl-8 pr-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-md text-xs text-[var(--text-strong)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <button
              type="button"
              onClick={() => setMxvOnly((prev) => !prev)}
              aria-pressed={mxvOnly}
              className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mxvOnly
                  ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--text-strong)]'
                  : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-strong)]'
              }`}
            >
              {mxvOnly ? t('hc.cw.mxvOn') : t('hc.cw.mxvOnly')}
            </button>

            <button
              type="button"
              data-testid="cw-has-data-toggle"
              onClick={() => setHasDataOnly((prev) => !prev)}
              aria-pressed={hasDataOnly}
              className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                hasDataOnly
                  ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--text-strong)]'
                  : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-strong)]'
              }`}
            >
              {hasDataOnly ? t('hc.cw.hasDataOn') : t('hc.cw.hasDataOnly')}
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[var(--border)]/60">
          <TrendDirectionFilter value={trendFilter} onChange={setTrendFilter} counts={trendCounts} />
          <MarketTrendBreadthBar counts={trendCounts} compact className="lg:min-w-[340px]" />
        </div>
      </section>

      {error && (
        <div className="bg-[var(--surface)] border border-[var(--negative)]/40 rounded-[var(--radius-md)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--negative)]">
          <ErrorNote error={error} text={t('hc.cw.loadFailBanner', { error: error.message })} />
          <button
            type="button"
            onClick={() => void fetchWorld()}
            className="px-3 py-1.5 bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-[var(--border)] rounded text-xs font-medium text-[var(--text-strong)] whitespace-nowrap self-start sm:self-auto"
          >
            {t('hc.cw.retry')}
          </button>
        </div>
      )}

      {/* Hero Cards Grid */}
      {loading && !overview ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-md)] animate-pulse"
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-8 text-center text-sm text-[var(--muted)] space-y-3">
          <p>{t('hc.cw.empty')}</p>
          {(trendFilter !== 'ALL' || hasDataOnly) && (
            <button
              type="button"
              onClick={() => {
                setTrendFilter('ALL');
                setHasDataOnly(false);
              }}
              className="px-3 py-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-xs font-medium text-[var(--text-strong)] hover:border-[var(--accent)]"
            >
              {t('hc.cw.resetFilters')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredItems.map((item, idx) => {
            const coverageStatus =
              datasets.length > 0
                ? classifyCommodityDataCoverage(datasets, quotesBySymbol, item.instrument.exchangeSymbol).status
                : null;
            return (
              <CommodityWorldCard
                key={item.instrument.id}
                item={item}
                scorecard={scorecardsById[item.instrument.id] ?? scorecardsById[item.instrument.exchangeSymbol]}
                coverageStatus={coverageStatus}
                lang={lang}
                priority={idx < 6}
                onSelect={() => openInstrumentIn(item.instrument.exchangeSymbol, 'commodity-profile')}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function CommodityWorldCard({
  item,
  scorecard,
  coverageStatus,
  lang,
  priority,
  onSelect,
}: {
  item: CommodityCycleSummary;
  scorecard?: Scorecard;
  coverageStatus: 'CANDLES_READY' | 'BENCHMARK_ONLY' | 'NO_DATA' | null;
  lang: 'vi' | 'en';
  priority: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const { instrument, quote, cyclePhase, bottomScore, bottomClassification, returns } = item;
  const visual = getCommodityVisual(instrument.id);
  const nameVi = visual?.nameVi ?? instrument.commodityProfile?.vietnameseName ?? instrument.productName;
  const mxvCode = instrument.mxvMapping?.mxvSymbol;
  const m1 = returns.m1;
  const trend = resolveInstrumentTrend({ scorecard, returns });
  // Change bar: |1M| capped at 30% fills half the track; blue = up, apricot = down.
  const barPct = m1 === null ? 0 : Math.min(Math.abs(m1) / 30, 1) * 50;
  const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

  return (
    <div
      onClick={onSelect}
      className="group relative text-left cursor-pointer shadow-[var(--shadow-card)] hover:border-[var(--accent)]/70 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden transition-colors flex flex-col"
    >
      <div className="relative h-20 w-full overflow-hidden">
        <CommodityHeroImage
          symbol={instrument.id}
          name={nameVi}
          category={instrument.category}
          priority={priority}
          className="w-full h-full"
          imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/60 to-[var(--bg)]/40" />
        <div className="absolute top-2 right-2">
          <span className="inline-flex items-center bg-[var(--bg)]/85 backdrop-blur-sm px-1.5 py-0.5 rounded border border-white/15">
            <DataStatusBadge status={quote.status} compact />
          </span>
        </div>
        <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between gap-3">
          <h3 className="text-base font-semibold text-[var(--text-strong)] tracking-tight truncate min-w-0">{nameVi}</h3>
          <div className="shrink-0 flex items-center gap-1.5">
            <TrendDirectionIcon trend={trend} size="md" />
            <p
              title={quote.price === null ? 'DATA_UNAVAILABLE' : undefined}
              className={`font-semibold tabular-nums text-right ${quote.price !== null ? 'text-base text-[var(--text-strong)]' : 'text-xs text-[var(--text)]/85'}`}
            >
              {quote.price !== null ? quote.price.toFixed(2) : t('hc.cw.noPrice')}
            </p>
          </div>
        </div>
      </div>

      <div className="px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <CyclePhaseBadge phase={cyclePhase} compact />
          </span>
          <span
            title={`Bottom Score: ${bottomScore !== null ? `${bottomScore}/100` : t('hc.cw.unscored')}`}
            className={`text-xs font-semibold tabular-nums ${getBottomScoreAccent(bottomClassification)}`}
          >
            {bottomScore !== null ? bottomScore : '—'}
          </span>
        </div>

        <div className="flex items-center gap-2" title={t('hc.cw.change1mTitle')}>
          <div
            className="relative h-1.5 flex-1 rounded-full bg-[var(--surface-3)]"
            role="img"
            aria-label={m1 === null ? t('hc.cw.change1mNone') : t('hc.cw.change1mVal', { v: fmt(m1) })}
          >
            <span aria-hidden="true" className="absolute -top-0.5 -bottom-0.5 left-1/2 w-px bg-[var(--border)]" />
            {m1 !== null && (
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 rounded-full ${m1 >= 0 ? 'bg-[var(--positive)]' : 'bg-[var(--negative)]'}`}
                style={m1 >= 0 ? { left: '50%', width: `${barPct}%` } : { right: '50%', width: `${barPct}%` }}
              />
            )}
          </div>
          <span className={`inline-flex items-center justify-end gap-0.5 text-xs font-semibold tabular-nums w-20 text-right ${m1 === null ? 'text-[var(--muted)]' : m1 >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}`}>
            {m1 !== null && (m1 >= 0 ? <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" /> : <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />)}
            <span>{m1 !== null ? fmt(m1) : '—'}</span>
          </span>
        </div>

        <details onClick={(e) => e.stopPropagation()} className="text-[11px] text-[var(--muted)]">
          <summary
            aria-label={t('hc.cw.detail', { name: nameVi })}
            className="cursor-pointer select-none text-[var(--faint)] hover:text-[var(--text)] list-none flex justify-center"
          >
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </summary>
          <dl className="mt-1.5 space-y-0.5">
            <div><dt className="inline text-[var(--faint)]">{t('hc.cw.exchange')}: </dt><dd className="inline font-mono">{instrument.exchange}:{instrument.exchangeSymbol}{mxvCode ? ` · MXV ${mxvCode}` : ''}</dd></div>
            <div><dt className="inline text-[var(--faint)]">{t('hc.cw.name')}: </dt><dd className="inline">{instrument.productName}</dd></div>
            <div><dt className="inline text-[var(--faint)]">{t('hc.cw.group')}: </dt><dd className="inline">{visual?.groupVi ?? instrument.category} · {visual?.originTag ?? instrument.exchange}</dd></div>
            <div><dt className="inline text-[var(--faint)]">{t('hc.cw.unit')}: </dt><dd className="inline">{quote.price !== null ? quote.unit : t('hc.cw.noFeed')}</dd></div>
            {trend.direction !== 'unavailable' && (
              <div><dt className="inline text-[var(--faint)]">{t('hc.cw.trendLabel')}: </dt><dd className="inline">{lang === 'vi' ? trend.labelVi : trend.labelEn}</dd></div>
            )}
            <div><dt className="inline text-[var(--faint)]">Bottom Score: </dt><dd className="inline">{bottomScore !== null ? `${bottomScore}/100` : t('hc.cw.unscored')}</dd></div>
            <div><dt className="inline text-[var(--faint)]">{t('hc.cw.change1m')}: </dt><dd className="inline">{m1 !== null ? fmt(m1) : '—'}</dd></div>
            {coverageStatus && (
              <div>
                <dt className="inline text-[var(--faint)]">{t('hc.cw.covLabel')}: </dt>
                <dd className={`inline ${coverageStatus === 'CANDLES_READY' ? 'text-[var(--positive)]' : 'text-[var(--muted)]'}`}>
                  {t(`hc.cw.cov.${coverageStatus}`)}
                </dd>
              </div>
            )}
            <div><dt className="inline text-[var(--faint)]">{t('hc.cw.supplyDemand')}: </dt><dd className="inline">{item.supplyDemandBias === 'DATA_UNAVAILABLE' ? '—' : item.supplyDemandBias}</dd></div>
          </dl>
          <div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onSelect(); }}
                aria-label={t('hc.cw.profileAria', { name: nameVi })}
                className="inline-flex items-center gap-1 min-h-10 font-medium text-[var(--accent)]"
              >
                <span aria-hidden="true">{t('hc.cw.profileLink')}</span> <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
        </details>
      </div>
    </div>
  );
}
