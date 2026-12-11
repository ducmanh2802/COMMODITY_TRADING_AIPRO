import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Minus, RefreshCw } from 'lucide-react';
import { HistorySeedNote } from '../../common/HistorySeedNote';
import { useHistorySeedDone } from '../../../hooks/useHistorySeed';
import type { TrendBoardResponse, TrendBoardRow, TrendLabel, TrendRuleDirection } from '../../../shared/types/analysis';
import { trendReasonKey } from '../../../shared/utils/trendReason';
import { explainTrendRow, SMALL_EDGE_PP } from '../../../shared/utils/trendExplain';
import { fmtFixed, useI18n } from '../../../i18n';
import type { TKey } from '../../../i18n/vi';
import { toUserError, type UserError } from '../../common/friendlyError';
import { ErrorNote } from '../../common/ErrorNote';
import { DataStatusBadge } from '../../common/DataStatusBadge';
import { DataFlagLines } from '../../common/DataFlagExplain';
import { useTerminal } from '../../../contexts/TerminalContext';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; error: UserError }
  | { kind: 'ok'; data: TrendBoardResponse };
type Filter = 'all' | TrendLabel;
type SortKey = 'score' | 'symbol' | 'up20' | 'edge';

const CHIP =
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap';
const CHIP_TONE: Record<TrendLabel, string> = {
  UP: 'text-[var(--positive)] border-[var(--positive)]/40 bg-[var(--positive)]/10',
  DOWN: 'text-[var(--negative)] border-[var(--negative)]/40 bg-[var(--negative)]/10',
  SIDEWAYS: 'text-[var(--muted)] border-[var(--border)] bg-[var(--border)]/30',
};
const DOT_TONE: Record<TrendRuleDirection, string> = {
  up: 'bg-[var(--positive)]',
  down: 'bg-[var(--negative)]',
  flat: 'bg-[var(--faint)]',
  na: 'border border-[var(--faint)]',
};
const BTN =
  'min-h-10 px-3 rounded-md border text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]';
const ON = 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]';
const OFF = 'border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]';

const signedPct = (v: number) => `${v > 0 ? '+' : v < 0 ? '\u2212' : ''}${fmtFixed(Math.abs(v), 0)}`;

function TrendChip({ vote }: { vote: NonNullable<TrendBoardRow['vote']> }) {
  const { t } = useI18n();
  const Icon = vote.label === 'UP' ? ArrowUp : vote.label === 'DOWN' ? ArrowDown : Minus;
  const strength = vote.label === 'SIDEWAYS' ? '' : ` (${t(`tro.strength.${vote.strength}` as TKey)})`;
  return (
    <span className={`${CHIP} ${CHIP_TONE[vote.label]}`} data-testid="tbd-chip" data-label={vote.label}>
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      {t(`tbd.dir.${vote.label}` as TKey)}
      {strength}
    </span>
  );
}

function RuleDots({ vote }: { vote: NonNullable<TrendBoardRow['vote']> }) {
  const { t } = useI18n();
  const nas = 7 - vote.availableRules;
  const summary = t('tbd.dots.summary', { ups: vote.ups, downs: vote.downs, flats: vote.flats, nas });
  return (
    <span role="img" aria-label={t('tbd.dots.aria', { summary })} className="inline-flex items-center gap-1" data-testid="tbd-dots">
      {vote.rules.map((r) => (
        <span key={r.id} title={`${t(`tro.rule.${r.id}` as TKey)}: ${t(`tbd.rule.${r.direction}` as TKey)}`} data-dir={r.direction} className={`w-2.5 h-2.5 rounded-full ${DOT_TONE[r.direction]}`} />
      ))}
    </span>
  );
}

function RateBar({ label, pct, n, accent }: { label: string; pct: number | null; n: number; accent: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-[4.5rem] shrink-0 text-[var(--muted)]">{label}</span>
      <span className="relative h-2 flex-1 rounded-full bg-[var(--border)]/50" aria-hidden="true">
        {pct !== null && (
          <span className={`absolute left-0 top-0 h-full rounded-full ${accent ? 'bg-[var(--accent)]/70' : 'bg-[var(--faint)]/70'}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        )}
        <span className="absolute top-[-2px] h-3 w-px bg-[var(--text)]/50" style={{ left: '50%' }} />
      </span>
      <span className="w-20 shrink-0 text-right font-mono tabular-nums text-[var(--text)]">
        {pct === null ? '\u2013' : `${fmtFixed(pct, 0)}%`} <span className="text-[var(--muted)]">{t('tbd.n', { n })}</span>
      </span>
    </div>
  );
}

function Row({ row, open, onToggle }: { row: TrendBoardRow; open: boolean; onToggle: () => void }) {
  const { t, lang } = useI18n();
  const { openInstrumentIn } = useTerminal();
  const vote = row.vote;
  const c20 = row.baseRates?.conditional.h20;
  const u20 = row.baseRates?.unconditional.h20;
  const explanation = useMemo(() => (open ? explainTrendRow(row, lang === 'en' ? 'en' : 'vi') : null), [open, row, lang]);
  const panelId = `tbd-panel-${row.symbol}`;
  const edge = row.edgeH20;
  const smallEdge = edge !== null && Math.abs(edge) < SMALL_EDGE_PP;

  return (
    <li className="rounded-lg border border-[var(--border)] bg-[var(--surface)]" data-testid={`tbd-row-${row.symbol}`} data-has-data={row.hasData}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="w-full min-h-12 text-left p-3 grid gap-3 grid-cols-1 md:grid-cols-[minmax(0,12rem)_9.5rem_auto_minmax(0,1fr)_7rem_9rem] md:items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-lg"
      >
        <span className="min-w-0 flex items-center gap-2">
          <ChevronDown className={`w-4 h-4 shrink-0 text-[var(--muted)] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--text-strong)]" data-testid="tbd-symbol">{row.symbol}</span>
            <span className="block text-[11px] text-[var(--muted)] truncate">
              {row.name}
              {row.lastClose !== null && <span className="font-mono tabular-nums"> · {fmtFixed(row.lastClose, 2)}</span>}
            </span>
          </span>
        </span>

        {vote ? (
          <>
            <span className="flex items-center gap-2 md:flex-col md:items-start md:gap-1">
              <TrendChip vote={vote} />
              <span className="text-xs font-mono tabular-nums text-[var(--muted)]" data-testid="tbd-score">
                {t('tbd.score')} {vote.score > 0 ? '+' : vote.score < 0 ? '\u2212' : ''}
                {Math.abs(vote.score)}/{vote.availableRules}
              </span>
            </span>
            <RuleDots vote={vote} />
            <span className="space-y-1 min-w-0" data-testid="tbd-up20">
              {c20 && u20 ? (
                <>
                  <RateBar label={t('tbd.now')} pct={c20.pctUp} n={c20.n} accent />
                  <RateBar label={t('tbd.normal')} pct={u20.pctUp} n={u20.n} accent={false} />
                  {c20.lowSample && <span role="note" className="block text-[11px] text-[var(--warning)]">{t('tbd.lowSample')}</span>}
                </>
              ) : (
                <span className="text-xs text-[var(--muted)]">{t('tbd.noBase')}</span>
              )}
            </span>
            <span className="text-xs" data-testid="tbd-edge" aria-label={edge === null ? undefined : t('tbd.edge.aria', { v: signedPct(edge) })}>
              {edge === null ? (
                <span className="text-[var(--muted)]">{'\u2013'}</span>
              ) : (
                <>
                  <span className={`font-mono tabular-nums font-semibold ${smallEdge ? 'text-[var(--muted)]' : 'text-[var(--text-strong)]'}`}>
                    {t('tbd.edge.pp', { v: signedPct(edge) })}
                  </span>
                  {smallEdge && <span className="block text-[11px] text-[var(--muted)]">{t('tbd.edge.small')}</span>}
                </>
              )}
            </span>
            <span className="text-xs font-mono tabular-nums text-[var(--text)]" data-testid="tbd-band" title={t('tbd.bandHint')}>
              {row.band20 ? `${fmtFixed(row.band20.low, 2)} \u2013 ${fmtFixed(row.band20.high, 2)}` : '\u2013'}
              <span className="block text-[11px] font-sans text-[var(--muted)]">{t('tbd.band')}</span>
            </span>
          </>
        ) : (
          <span className="md:col-span-5 text-xs text-[var(--muted)]" data-testid="tbd-reason">{t(trendReasonKey(row.reasonCode) as TKey)}</span>
        )}
      </button>

      <div className="px-3 pb-2 flex flex-wrap items-center gap-2">
        <DataStatusBadge status={row.status} sourceQuality={row.sourceQuality ?? undefined} rollUnadjusted={row.rollUnadjusted} />
      </div>

      {open && explanation && (
        <div id={panelId} className="border-t border-[var(--border)] p-3 space-y-2 text-xs leading-relaxed text-[var(--text)]" data-testid={`tbd-explain-${row.symbol}`}>
          <h4 className="font-semibold text-[var(--text-strong)]">{t('tbd.explain.title')}</h4>
          {explanation.sections.map((s) => (
            <p key={s.id} data-section={s.id} className={s.id === 'caveats' ? 'text-[var(--muted)]' : undefined}>
              {s.text}
            </p>
          ))}
          <p className="text-[11px] text-[var(--muted)]">{t('tbd.explain.rule')}</p>
          <DataFlagLines flags={{ status: row.status, sourceQuality: row.sourceQuality, rollUnadjusted: row.rollUnadjusted }} testId={`tbd-flags-${row.symbol}`} />
          <button
            type="button"
            onClick={() => openInstrumentIn(row.symbol, 'technical')}
            className="min-h-10 px-3 rounded-md border border-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-soft)] font-medium"
          >
            {t('tbd.open', { symbol: row.symbol })}
          </button>
        </div>
      )}
    </li>
  );
}

function sortRows(rows: TrendBoardRow[], key: SortKey, dir: 1 | -1): TrendBoardRow[] {
  const val = (r: TrendBoardRow): number | string => {
    switch (key) {
      case 'symbol': return r.symbol;
      case 'score': return r.vote?.score ?? 0;
      case 'up20': return r.baseRates?.conditional.h20.pctUp ?? -1;
      case 'edge': return r.edgeH20 ?? -999;
    }
  };
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
    return c * dir || a.symbol.localeCompare(b.symbol);
  });
}

export function TrendBoardView() {
  const { t } = useI18n();
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [req, setReq] = useState({ n: 0, force: false });
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'score', dir: -1 });
  const [openSym, setOpenSym] = useState<string | null>(null);
  useHistorySeedDone(() => setReq((r) => ({ n: r.n + 1, force: false })));

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => (s.kind === 'ok' ? s : { kind: 'loading' }));
    (async () => {
      try {
        const res = await fetch(`/api/analysis/trend-board?timeframe=D1${req.force ? '&refresh=1' : ''}`, { signal: ctrl.signal });
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { httpStatus: res.status });
        const data = (await res.json()) as TrendBoardResponse;
        if (!ctrl.signal.aborted) setState({ kind: 'ok', data });
      } catch (err) {
        if (!ctrl.signal.aborted) setState({ kind: 'error', error: toUserError(err, t('tbd.err')) });
      } finally {
        if (!ctrl.signal.aborted) setRefreshing(false);
      }
    })();
    return () => ctrl.abort();
  }, [req, t]);

  const rows = state.kind === 'ok' ? state.data.rows : [];
  const withData = rows.filter((r) => r.hasData);
  const noData = rows.filter((r) => !r.hasData);
  const counts = useMemo(
    () => ({
      all: withData.length,
      UP: withData.filter((r) => r.vote?.label === 'UP').length,
      DOWN: withData.filter((r) => r.vote?.label === 'DOWN').length,
      SIDEWAYS: withData.filter((r) => r.vote?.label === 'SIDEWAYS').length,
    }),
    [withData],
  );
  const shown = useMemo(
    () => sortRows(filter === 'all' ? withData : withData.filter((r) => r.vote?.label === filter), sort.key, sort.dir),
    [withData, filter, sort],
  );
  const toggle = useCallback((sym: string) => setOpenSym((cur) => (cur === sym ? null : sym)), []);
  const pickSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'symbol' ? 1 : -1 }));

  return (
    <section className="space-y-4" aria-labelledby="tbd-heading" data-testid="trend-board">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h2 id="tbd-heading" className="text-base font-semibold text-[var(--text-strong)]">{t('tbd.title')}</h2>
          <p className="text-xs text-[var(--text)]/70 mt-0.5 max-w-3xl">{t('tbd.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {state.kind === 'ok' && (
            <span className="text-[11px] text-[var(--muted)]">
              {t('tbd.asOf', { time: new Date(state.data.asOf).toLocaleTimeString() })}
              {state.data.stale ? ` · ${t('tbd.stale')}` : ''}
            </span>
          )}
          <button type="button" onClick={() => { setRefreshing(true); setReq((r) => ({ n: r.n + 1, force: true })); }} disabled={refreshing} className={`${BTN} ${OFF} inline-flex items-center gap-1.5 disabled:opacity-50`}>
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {t('tbd.refresh')}
          </button>
        </div>
      </div>

      <div role="note" data-testid="tbd-honesty" className="rounded-md border border-[var(--warning)]/50 bg-[var(--warning)]/10 px-3 py-2 text-xs text-[var(--text-strong)] space-y-1">
        <p className="font-semibold">{t('tbd.honesty.title')}</p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>{t('tbd.honesty.1')}</li>
          <li>{t('tbd.honesty.2')}</li>
          <li>{t('tbd.honesty.3')}</li>
        </ul>
      </div>

      {state.kind === 'loading' && (
        <p role="status" className="text-xs font-mono text-[var(--text)]/60 py-6 text-center" data-testid="tbd-loading">{t('tbd.loading')}</p>
      )}
      {state.kind === 'error' && (
        <div data-testid="tbd-error"><ErrorNote error={state.error} onRetry={() => setReq((r) => ({ n: r.n + 1, force: false }))} className="text-[var(--negative)]" /></div>
      )}

      {state.kind === 'ok' && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="group" aria-label={t('tbd.filter.label')} className="flex flex-wrap gap-2">
              {(['all', 'UP', 'DOWN', 'SIDEWAYS'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  data-testid={`tbd-filter-${f}`}
                  onClick={() => setFilter(f)}
                  className={`${BTN} ${filter === f ? ON : OFF}`}
                >
                  {t('tbd.filter.count', { label: f === 'all' ? t('tbd.filter.all') : t(`tbd.dir.${f}` as TKey), n: counts[f] })}
                </button>
              ))}
            </div>
            <div role="group" aria-label={t('tbd.sort.label')} className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--muted)]">{t('tbd.sort.label')}:</span>
              {(['score', 'symbol', 'up20', 'edge'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={sort.key === k}
                  data-testid={`tbd-sort-${k}`}
                  onClick={() => pickSort(k)}
                  className={`${BTN} ${sort.key === k ? ON : OFF}`}
                >
                  {t(`tbd.sort.${k}` as TKey)}
                  {sort.key === k ? (sort.dir === 1 ? ' \u2191' : ' \u2193') : ''}
                </button>
              ))}
            </div>
          </div>

          {withData.length === 0 ? (
            <p className="text-sm text-[var(--muted)] py-4 text-center" data-testid="tbd-empty">{t('tbd.empty.all')}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-[var(--muted)] py-4 text-center" data-testid="tbd-empty">{t('tbd.empty')}</p>
          ) : (
            <ul className="space-y-2" aria-label={t('tbd.list.aria')} data-testid="tbd-list">
              {shown.map((r) => (
                <Row key={r.symbol} row={r} open={openSym === r.symbol} onToggle={() => toggle(r.symbol)} />
              ))}
            </ul>
          )}

          {filter === 'all' && noData.length > 0 && (
            <div className="space-y-2" data-testid="tbd-nodata">
              <h3 className="text-xs font-semibold text-[var(--text-strong)]">{t('tbd.noData.section', { n: noData.length })}</h3>
              <HistorySeedNote />
              <p className="text-xs text-[var(--muted)]">{t('tbd.noData.hint')}</p>
              <ul className="space-y-2">
                {noData.map((r) => (
                  <Row key={r.symbol} row={r} open={openSym === r.symbol} onToggle={() => toggle(r.symbol)} />
                ))}
              </ul>
            </div>
          )}

          <details className="text-xs text-[var(--text)]/75" data-testid="tbd-how">
            <summary className="cursor-pointer select-none min-h-10 inline-flex items-center text-[var(--accent-text)]">{t('tbd.details')}</summary>
            <p className="mt-1 leading-relaxed">{t('tbd.how')}</p>
          </details>
        </>
      )}
    </section>
  );
}
