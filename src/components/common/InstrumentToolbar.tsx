import { useMemo } from 'react';
import { useTerminal } from '../../contexts/TerminalContext';
import type { Timeframe } from '../../shared/types/instrument';
import { useT } from '../../i18n';
import {
  getAvailableTimeframes,
  hasCandlesForSymbol,
  pickFallbackReadySymbols,
} from '../../shared/utils/dataCoverage';

const TIMEFRAMES: Timeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'];

interface InstrumentToolbarProps {
  showTimeframe?: boolean;
  rightSlot?: React.ReactNode;
}

export function InstrumentToolbar({ showTimeframe = true, rightSlot }: InstrumentToolbarProps) {
  const {
    instruments,
    selectedSymbol,
    setSelectedSymbol,
    timeframe,
    setTimeframe,
    datasets,
    loading,
    setActiveModule,
  } = useTerminal();
  const t = useT();

  const availableTfs = useMemo(
    () => new Set(getAvailableTimeframes(datasets, selectedSymbol)),
    [datasets, selectedSymbol]
  );

  const hasCurrentTfCandles = useMemo(() => {
    if (datasets.length === 0) return true;
    return hasCandlesForSymbol(datasets, selectedSymbol, showTimeframe ? timeframe : undefined);
  }, [datasets, selectedSymbol, timeframe, showTimeframe]);

  const fallbackSymbols = useMemo(
    () => pickFallbackReadySymbols(datasets, showTimeframe ? timeframe : 'D1'),
    [datasets, showTimeframe, timeframe]
  );

  const showUnavailableHint = !loading && datasets.length > 0 && !hasCurrentTfCandles;

  return (
    <div className="space-y-2">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0 max-w-full">
          <div className="min-w-0 max-w-full">
            <label htmlFor="toolbar-symbol-select" className="sr-only">
              {t('chart.toolbar.selectContract')}
            </label>
            <select
              id="toolbar-symbol-select"
              value={selectedSymbol}
              onChange={(e) => setSelectedSymbol(e.target.value)}
              className="max-w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-3 py-1.5 min-h-9 text-xs font-mono text-[var(--text-strong)] focus:outline-none focus:border-[var(--accent)]"
            >
              {instruments.map((inst) => {
                const ready =
                  datasets.length === 0 || hasCandlesForSymbol(datasets, inst.exchangeSymbol);
                return (
                  <option key={inst.id} value={inst.exchangeSymbol}>
                    {inst.exchangeSymbol} ({inst.exchange}) · {inst.productName}
                    {datasets.length > 0
                      ? ` · ${ready ? t('chart.toolbar.readyTag') : t('chart.toolbar.noDataTag')}`
                      : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {showTimeframe && (
            <div className="flex flex-wrap items-center gap-1 bg-[var(--bg)] border border-[var(--border)] rounded-md p-0.5">
              {TIMEFRAMES.map((tf) => {
                const hasTf = datasets.length === 0 || availableTfs.has(tf);
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-2 py-1 min-h-8 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                      timeframe === tf
                        ? 'bg-[var(--accent)] text-white'
                        : hasTf
                          ? 'text-[var(--text)]/80 hover:text-[var(--text-strong)]'
                          : 'text-[var(--text)]/35 hover:text-[var(--text)]/65'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
      </div>

      {showUnavailableHint && (
        <div
          role="status"
          data-testid="toolbar-no-candles-hint"
          className="bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>{t('chart.toolbar.noTfBanner', { symbol: selectedSymbol, tf: timeframe })}</span>
            {fallbackSymbols.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => setSelectedSymbol(sym)}
                className="px-2.5 py-1 min-h-8 rounded border border-[var(--border)] bg-[var(--surface-2)] font-mono text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
              >
                {sym}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setActiveModule('charts')}
            className="text-xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
          >
            {t('chart.toolbar.importCta')}
          </button>
        </div>
      )}
    </div>
  );
}
