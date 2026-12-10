import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fmtFixed, useI18n, type TKey } from '../../../i18n';
import type { CommodityCycleSummary, CycleMarketOverview, CycleTimeframeKey } from '../../../shared/types/cycle';
import { fetchJsonWithRetry } from '../../../shared/utils/http';
import {
  evaluateCycleSummaryMtf,
  matchesMtfMatrixFilter,
  type MtfMatrixFilter,
  type TrendConsensusResult,
} from '../../../shared/utils/marketTrendEngine';
import type { InstrumentTrend, TrendDirection } from '../../../shared/utils/trendDirection';
import { ErrorNote } from '../../common/ErrorNote';
import { toUserError, type UserError } from '../../common/friendlyError';
import { TrendDirectionIcon } from '../../common/TrendDirectionIcon';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { SkeletonCards } from '../../ui/Skeleton';

const TF_COLUMNS: Array<{ key: CycleTimeframeKey; shortLabel: string }> = [
  { key: 'MONTHLY', shortLabel: 'MN' },
  { key: 'WEEKLY', shortLabel: 'W1' },
  { key: 'DAILY', shortLabel: 'D1' },
  { key: 'H4', shortLabel: 'H4' },
];

const MATRIX_FILTERS: MtfMatrixFilter[] = [
  'ALL',
  'ALIGNED_UP',
  'PULLBACK_UP',
  'RELIEF_DOWN',
  'ALIGNED_DOWN',
  'SIDEWAYS',
];

function toInstrumentTrend(dir: TrendDirection): InstrumentTrend {
  if (dir === 'up') {
    return {
      direction: 'up',
      level: null,
      labelVi: 'Xu hướng Tăng',
      labelEn: 'Bullish trend',
      shortVi: 'Tăng',
      shortEn: 'Up',
      source: 'scorecard',
    };
  }
  if (dir === 'down') {
    return {
      direction: 'down',
      level: null,
      labelVi: 'Xu hướng Giảm',
      labelEn: 'Bearish trend',
      shortVi: 'Giảm',
      shortEn: 'Down',
      source: 'scorecard',
    };
  }
  if (dir === 'flat') {
    return {
      direction: 'flat',
      level: null,
      labelVi: 'Đi ngang / Tích luỹ',
      labelEn: 'Sideways',
      shortVi: 'Ngang',
      shortEn: 'Flat',
      source: 'scorecard',
    };
  }
  return {
    direction: 'unavailable',
    level: null,
    labelVi: 'Chưa đủ dữ liệu',
    labelEn: 'Unavailable',
    shortVi: '—',
    shortEn: '—',
    source: 'none',
  };
}

function fmtSignedPct(v: number | null): { text: string; cls: string } {
  if (v === null || !Number.isFinite(v)) {
    return { text: '—', cls: 'text-[var(--faint)]' };
  }
  const abs = Math.abs(v);
  const formatted = abs >= 10 ? abs.toFixed(1) : abs.toFixed(2);
  if (v > 0.05) return { text: `+${formatted}%`, cls: 'text-[var(--positive)]' };
  if (v < -0.05) return { text: `−${formatted}%`, cls: 'text-[var(--negative)]' };
  return { text: `${formatted}%`, cls: 'text-[var(--muted)]' };
}

function regimeTextCls(dir: TrendDirection): string {
  if (dir === 'up') return 'text-[var(--positive)]';
  if (dir === 'down') return 'text-[var(--negative)]';
  if (dir === 'flat') return 'text-[var(--warning)]';
  return 'text-[var(--muted)]';
}

interface MatrixRow {
  summary: CommodityCycleSummary;
  consensus: TrendConsensusResult;
}

export function MtfTrendMatrix({
  category,
  onSelectInstrument,
}: {
  category: string;
  onSelectInstrument: (instrumentId: string, exchangeSymbol: string) => void;
}) {
  const { t, lang } = useI18n();
  const isVi = lang !== 'en';
  const [overview, setOverview] = useState<CycleMarketOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UserError | null>(null);
  const [filter, setFilter] = useState<MtfMatrixFilter>('ALL');

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchJsonWithRetry<CycleMarketOverview>('/api/cycle/overview', { signal });
      if (!signal?.aborted) setOverview(data);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(toUserError(err));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  const rowsInCategory = useMemo<MatrixRow[]>(() => {
    const list = overview?.commodities ?? [];
    return list
      .filter((c) => category === 'ALL' || c.instrument.category === category)
      .map((summary) => ({
        summary,
        consensus: evaluateCycleSummaryMtf(summary),
      }));
  }, [overview, category]);

  const filterCounts = useMemo(() => {
    const map: Record<MtfMatrixFilter, number> = {
      ALL: rowsInCategory.length,
      ALIGNED_UP: 0,
      PULLBACK_UP: 0,
      RELIEF_DOWN: 0,
      ALIGNED_DOWN: 0,
      SIDEWAYS: 0,
    };
    for (const r of rowsInCategory) {
      for (const f of MATRIX_FILTERS) {
        if (f !== 'ALL' && matchesMtfMatrixFilter(r.consensus, f)) {
          map[f]++;
        }
      }
    }
    return map;
  }, [rowsInCategory]);

  const filteredRows = useMemo(() => {
    return rowsInCategory
      .filter((r) => matchesMtfMatrixFilter(r.consensus, filter))
      .sort((a, b) => {
        const ca = a.consensus.clarityScore ?? -1;
        const cb = b.consensus.clarityScore ?? -1;
        if (cb !== ca) return cb - ca;
        const na = isVi ? (a.summary.instrument.commodityProfile?.vietnameseName ?? a.summary.instrument.productName) : a.summary.instrument.productName;
        const nb = isVi ? (b.summary.instrument.commodityProfile?.vietnameseName ?? b.summary.instrument.productName) : b.summary.instrument.productName;
        return na.localeCompare(nb, lang);
      });
  }, [rowsInCategory, filter, isVi, lang]);

  return (
    <div className="space-y-4" data-testid="mtf-trend-matrix">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text-strong)]">{t('mtf.matrix.title')}</h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">{t('mtf.matrix.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {t('sc.refresh')}
          </button>
        </div>

        {/* Interactive regime quick-filter chips */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('mtf.matrix.title')}>
          {MATRIX_FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={active}
                data-testid={`mtf-filter-${f}`}
                onClick={() => setFilter(f)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)] font-semibold'
                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-strong)] hover:border-[var(--accent)]/60'
                }`}
              >
                <span>{t(`mtf.matrix.filter.${f}` as TKey)}</span>
                <span className="tabular-nums opacity-80">{filterCounts[f]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <Card tone="warning" className="flex flex-wrap items-center justify-between gap-2">
          <ErrorNote error={error} text={t('mtf.matrix.error', { msg: error.message })} />
          <button type="button" onClick={() => void load()} className="text-xs underline">
            {t('sc.retry')}
          </button>
        </Card>
      )}

      {loading && !overview && <SkeletonCards count={6} />}

      {overview && filteredRows.length === 0 && (
        <EmptyState
          title={t('mtf.matrix.empty')}
          action={
            filter !== 'ALL' ? (
              <button
                type="button"
                onClick={() => setFilter('ALL')}
                className="mt-1 px-3 py-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-xs font-medium text-[var(--text-strong)] hover:border-[var(--accent)]"
              >
                {t('mtf.matrix.reset')}
              </button>
            ) : undefined
          }
        />
      )}

      {overview && filteredRows.length > 0 && (
        <>
          {/* Mobile card layout */}
          <ul className="sm:hidden space-y-2.5" aria-label={t('mtf.matrix.title')}>
            {filteredRows.map(({ summary, consensus }) => {
              const inst = summary.instrument;
              const name = isVi ? (inst.commodityProfile?.vietnameseName ?? inst.productName) : inst.productName;
              const w1 = fmtSignedPct(summary.returns.w1);
              const m1 = fmtSignedPct(summary.returns.m1);
              return (
                <li key={inst.id}>
                  <Card
                    className="cursor-pointer space-y-2.5"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectInstrument(inst.id, inst.exchangeSymbol)}
                    onKeyDown={(e: React.KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectInstrument(inst.id, inst.exchangeSymbol);
                      }
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-strong)] truncate">{name}</div>
                        <div className="text-[11px] font-mono text-[var(--faint)]">
                          {inst.exchangeSymbol} · {inst.exchange}
                        </div>
                      </div>
                      <span className="text-sm font-bold tabular-nums text-[var(--text-strong)] shrink-0">
                        {consensus.clarityScore !== null ? `${consensus.clarityScore}/100` : '—'}
                      </span>
                    </div>

                    <div className={`text-xs font-semibold ${regimeTextCls(consensus.direction)}`}>
                      {isVi ? consensus.labelVi : consensus.labelEn}
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-[var(--border)]/70">
                      {TF_COLUMNS.map((col) => {
                        const reading = consensus.timeframeReadings.find((r) => r.timeframe === col.key);
                        const dir = reading?.direction ?? 'unavailable';
                        return (
                          <div key={col.key} className="rounded bg-[var(--bg)] border border-[var(--border)]/60 px-2 py-1 flex items-center justify-between gap-1">
                            <span className="text-[10px] font-mono text-[var(--muted)]">{col.shortLabel}</span>
                            {dir === 'unavailable' ? (
                              <span className="text-[10px] text-[var(--faint)]">—</span>
                            ) : (
                              <TrendDirectionIcon trend={toInstrumentTrend(dir)} size="sm" />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--muted)]">
                      <span>
                        {t('mtf.matrix.col.pct10y')}:{' '}
                        <strong className="text-[var(--text-strong)]">
                          {summary.percentile10Y !== null ? `${fmtFixed(summary.percentile10Y, 0)}%` : '—'}
                        </strong>
                      </span>
                      <span>
                        1W <span className={w1.cls}>{w1.text}</span> · 1M <span className={m1.cls}>{m1.text}</span>
                      </span>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>

          {/* Desktop matrix table */}
          <Card padded={false} className="overflow-x-auto hidden sm:block">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="text-left text-xs text-[var(--muted)] border-b border-[var(--border)] whitespace-nowrap">
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('mtf.matrix.col.instrument')}</th>
                  {TF_COLUMNS.map((col) => (
                    <th key={col.key} scope="col" className="px-2.5 py-2.5 font-medium text-center font-mono">
                      {col.shortLabel}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('mtf.matrix.col.regime')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium text-right">{t('mtf.matrix.col.clarity')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium text-right">{t('mtf.matrix.col.pct10y')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium text-right">{t('mtf.matrix.col.returns')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {filteredRows.map(({ summary, consensus }) => {
                  const inst = summary.instrument;
                  const name = isVi ? (inst.commodityProfile?.vietnameseName ?? inst.productName) : inst.productName;
                  const w1 = fmtSignedPct(summary.returns.w1);
                  const m1 = fmtSignedPct(summary.returns.m1);
                  return (
                    <tr
                      key={inst.id}
                      tabIndex={0}
                      onClick={() => onSelectInstrument(inst.id, inst.exchangeSymbol)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectInstrument(inst.id, inst.exchangeSymbol);
                        }
                      }}
                      className="hover:bg-[var(--surface-2)] cursor-pointer focus:outline-none focus:bg-[var(--surface-2)]"
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[var(--text-strong)]">{name}</div>
                        <div className="text-[11px] font-mono text-[var(--faint)]">
                          {inst.exchangeSymbol} · {inst.exchange}
                        </div>
                      </td>

                      {TF_COLUMNS.map((col) => {
                        const reading = consensus.timeframeReadings.find((r) => r.timeframe === col.key);
                        const dir = reading?.direction ?? 'unavailable';
                        return (
                          <td key={col.key} className="px-2.5 py-2.5 text-center">
                            {dir === 'unavailable' ? (
                              <span className="text-xs text-[var(--faint)]">—</span>
                            ) : (
                              <span className="inline-flex items-center justify-center gap-1">
                                <TrendDirectionIcon trend={toInstrumentTrend(dir)} size="sm" showLabel />
                              </span>
                            )}
                          </td>
                        );
                      })}

                      <td className="px-3 py-2.5">
                        <div className={`text-xs font-semibold ${regimeTextCls(consensus.direction)}`}>
                          {isVi ? consensus.labelVi : consensus.labelEn}
                        </div>
                        {consensus.availableTimeframes > 0 && (
                          <div className="text-[11px] text-[var(--faint)] tabular-nums">
                            {t('trend.consensus.aligned', {
                              a: consensus.alignedCount,
                              b: consensus.availableTimeframes,
                            })}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {consensus.clarityScore !== null ? (
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-16 h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${consensus.clarityScore}%`,
                                  background:
                                    consensus.direction === 'up'
                                      ? 'var(--positive)'
                                      : consensus.direction === 'down'
                                        ? 'var(--negative)'
                                        : 'var(--warning)',
                                }}
                              />
                            </div>
                            <span className="text-xs font-bold text-[var(--text-strong)]">{consensus.clarityScore}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--faint)]">—</span>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--text)]">
                        {summary.percentile10Y !== null ? `${fmtFixed(summary.percentile10Y, 0)}%` : '—'}
                      </td>

                      <td className="px-3 py-2.5 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                        <span className={w1.cls}>{w1.text}</span>
                        <span className="text-[var(--faint)] mx-1">/</span>
                        <span className={m1.cls}>{m1.text}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
