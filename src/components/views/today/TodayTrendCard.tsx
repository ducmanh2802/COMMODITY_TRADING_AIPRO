import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTerminal } from '../../../contexts/TerminalContext';
import { fmtDateTime, useI18n } from '../../../i18n';
import type { TrendBoardResponse, TrendBoardRow, TrendLabel } from '../../../shared/types/analysis';
import { fetchJsonWithRetry } from '../../../shared/utils/http';
import { explainTrendRow } from '../../../shared/utils/trendExplain';
import { useWatchlist } from '../../watchlist/watchlistStore';
import { Card } from '../../ui/Card';
import { Skeleton } from '../../ui/Skeleton';
import { summarizeTrend } from './trendCardMath';

const btn = 'inline-flex items-center min-h-10 px-3 py-2 rounded-md text-sm font-medium';
const TONE: Record<TrendLabel, string> = {
  UP: 'bg-[var(--positive)]/15 text-[var(--positive)]',
  DOWN: 'bg-[var(--negative)]/15 text-[var(--negative)]',
  SIDEWAYS: 'bg-[var(--surface-2)] text-[var(--muted)]',
};
const LABEL_KEY = { UP: 'tdt.up', DOWN: 'tdt.down', SIDEWAYS: 'tdt.side' } as const satisfies Record<TrendLabel, string>;

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; rows: TrendBoardRow[]; asOf: string | null; stale: boolean };

/** Runs `fn` when the browser is idle (short fallback timer where requestIdleCallback is missing). */
function whenIdle(fn: () => void): () => void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
  if (typeof w.requestIdleCallback === 'function') {
    const h = w.requestIdleCallback(fn, { timeout: 2000 });
    return () => w.cancelIdleCallback?.(h);
  }
  const h = window.setTimeout(fn, 300);
  return () => window.clearTimeout(h);
}

/** "Xu hướng hôm nay": compact digest of the trend board. Description of state, never a forecast. */
export function TodayTrendCard() {
  const { t, lang } = useI18n();
  const { openInstrumentIn, setActiveModule } = useTerminal();
  const { items } = useWatchlist();
  const [state, setState] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    const cancelIdle = whenIdle(() => {
      fetchJsonWithRetry<TrendBoardResponse>('/api/analysis/trend-board?timeframe=D1', { signal: ctrl.signal }, { retries: 1, delayMs: 300 })
        .then((r) => {
          if (!ctrl.signal.aborted) setState({ kind: 'ok', rows: Array.isArray(r?.rows) ? r.rows : [], asOf: typeof r?.asOf === 'string' ? r.asOf : null, stale: r?.stale === true });
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setState({ kind: 'error' });
        });
    });
    return () => {
      cancelIdle();
      ctrl.abort();
    };
  }, []);

  const watchSyms = useMemo(() => items.map((i) => i.instrumentId), [items]);
  const sum = useMemo(() => (state.kind === 'ok' ? summarizeTrend(state.rows, watchSyms, 3) : null), [state, watchSyms]);

  const openBoard = () => setActiveModule('trend-board');
  const boardBtn = (
    <button
      type="button"
      data-testid="today-trend-board"
      onClick={openBoard}
      className={`${btn} border border-[var(--border)] text-[var(--text-strong)] hover:border-[var(--accent)]`}
    >
      {t('tdt.open')}
    </button>
  );
  const symBtn = (r: TrendBoardRow, children: ReactNode, cls: string) => (
    <button
      type="button"
      data-testid={`today-trend-sym-${r.symbol}`}
      title={t('tdt.openSym', { symbol: r.symbol })}
      onClick={() => openInstrumentIn(r.symbol, 'technical')}
      className={`${cls} min-h-10 text-left hover:border-[var(--accent)]`}
    >
      {children}
    </button>
  );

  let body;
  if (state.kind === 'loading') {
    body = <div role="status" aria-busy="true" aria-label={t('tdt.loading')}><Skeleton className="h-24" /></div>;
  } else if (state.kind === 'error' || !sum || sum.counts.total === 0) {
    body = (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--muted)]" data-testid="today-trend-fallback">{state.kind === 'error' ? t('tdt.err') : t('tdt.empty')}</p>
        {boardBtn}
      </div>
    );
  } else {
    const { counts, top, watch } = sum;
    body = (
      <div className="space-y-3">
        <ul className="flex flex-wrap gap-2" aria-label={t('tdt.counts', { up: counts.up, down: counts.down, side: counts.sideways })} data-testid="today-trend-counts">
          {(['UP', 'DOWN', 'SIDEWAYS'] as const).map((k) => {
            const n = k === 'UP' ? counts.up : k === 'DOWN' ? counts.down : counts.sideways;
            return (
              <li key={k} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${TONE[k]}`}>
                {t(LABEL_KEY[k])} <span className="tabular-nums font-bold" data-testid={`today-trend-count-${k}`}>{n}</span>
              </li>
            );
          })}
        </ul>

        <div>
          <h3 className="text-xs font-semibold text-[var(--muted)] mb-1.5">{t('tdt.top')}</h3>
          <ul className="grid gap-2 md:grid-cols-3">
            {top.map((r) => {
              const label = r.vote?.label ?? 'SIDEWAYS';
              const headline = explainTrendRow(r, lang).sections[0]?.text ?? '';
              return (
                <li key={r.symbol} className="min-w-0">
                  {symBtn(
                    r,
                    <>
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-strong)] truncate">{r.symbol}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${TONE[label]}`}>
                          {t(LABEL_KEY[label])} · {t('tdt.score', { score: r.vote?.score ?? 0 })}
                        </span>
                      </span>
                      <span className="mt-1 block text-xs text-[var(--text)] break-words">{headline}</span>
                    </>,
                    'w-full block rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3'
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        {watch.length > 0 && (
          <div data-testid="today-trend-watch">
            <h3 className="text-xs font-semibold text-[var(--muted)] mb-1.5">{t('tdt.watch')}</h3>
            <ul className="flex flex-wrap gap-2">
              {watch.map((r) => {
                const label = r.vote?.label ?? 'SIDEWAYS';
                return (
                  <li key={r.symbol}>
                    {symBtn(
                      r,
                      <>
                        <span className="font-semibold text-[var(--text-strong)]">{r.symbol}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[label]}`}>{t(LABEL_KEY[label])}</span>
                      </>,
                      'inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1'
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <p className="text-xs text-[var(--muted)]" data-testid="today-trend-asof">
          {state.kind === 'ok' && state.asOf ? t('tdt.asOf', { time: fmtDateTime(state.asOf) }) : t('tdt.noTime')}
          {state.kind === 'ok' && state.stale ? ` · ${t('tdt.stale')}` : ''}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted)] flex-1 basis-60" data-testid="today-trend-honest">{t('tdt.honest')}</p>
          <button
            type="button"
            data-testid="today-trend-board"
            onClick={openBoard}
            className={`${btn} gap-1 border border-[var(--border)] text-[var(--text-strong)] hover:border-[var(--accent)]`}
          >
            {t('tdt.open')}
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <Card as="section" aria-label={t('tdt.title')} data-testid="today-trend">
      <h2 className="text-sm font-semibold text-[var(--text-strong)] mb-2">{t('tdt.title')}</h2>
      {body}
    </Card>
  );
}
