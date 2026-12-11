import { useEffect, useMemo, useState } from 'react';
import { Radar } from 'lucide-react';
import { useTerminal } from '../../contexts/TerminalContext';
import type { TradeScannerOpportunity } from '../../shared/types/analysis';
import type { ExchangeCode, ProductCategory, Timeframe, TradingStyle } from '../../shared/types/instrument';
import type { ScorecardListResponse } from '../../shared/types/scorecard';
import { DataStatusBadge } from '../common/DataStatusBadge';
import { fmtDateTime, fmtFixed, useI18n } from '../../i18n';
import { toUserError, type UserError } from '../common/friendlyError';
import { ErrorNote } from '../common/ErrorNote';
import { InsightBox, ToolPurposeBanner } from '../common/ToolGuideAndInsight';
import { interpretScannerSummary } from '../../shared/utils/advancedInsights';
import { safeReadJson } from '../../shared/utils/http';
import { classifySetupTrendAlignment, type SetupTrendAlignment } from '../../shared/utils/marketTrendEngine';
import { resolveInstrumentTrend, type TrendDirection } from '../../shared/utils/trendDirection';

interface ScannerApiResponse {
  scannedAt: string;
  tradingStyle: TradingStyle;
  timeframe: Timeframe;
  opportunities: TradeScannerOpportunity[];
  unavailableInstruments: Array<{ symbol: string; exchange: ExchangeCode; reason: string }>;
}

export function ScannerView() {
  const { instruments, timeframe, tradingStyle, openInstrumentIn } = useTerminal();
  const { t, lang } = useI18n();

  const [category, setCategory] = useState<'ALL' | ProductCategory>('ALL');
  const [exchange, setExchange] = useState<'ALL' | ExchangeCode>('ALL');
  const [style, setStyle] = useState<TradingStyle>(tradingStyle);
  const [tf, setTf] = useState<Timeframe>(timeframe);
  const [minRiskReward, setMinRiskReward] = useState('1.5');
  const [minSetupScore, setMinSetupScore] = useState('50');
  const [maxAtrPct, setMaxAtrPct] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [trendBySymbol, setTrendBySymbol] = useState<Map<string, TrendDirection>>(() => new Map());

  const [result, setResult] = useState<ScannerApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<UserError | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/scorecard', { signal: ctrl.signal })
      .then((res) => (res.ok ? safeReadJson<ScorecardListResponse>(res) : null))
      .then((body) => {
        if (ctrl.signal.aborted || !body?.scorecards) return;
        const map = new Map<string, TrendDirection>();
        for (const sc of body.scorecards) {
          const dir = resolveInstrumentTrend({ scorecard: sc, changePct: sc.price.changePct }).direction;
          map.set(sc.exchangeSymbol, dir);
        }
        setTrendBySymbol(map);
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, []);

  const visibleOpportunities = useMemo(() => {
    if (!result) return [];
    if (directionFilter === 'ALL') return result.opportunities;
    return result.opportunities.filter((opp) => opp.direction === directionFilter);
  }, [result, directionFilter]);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        tradingStyle: style,
        timeframe: tf,
        minRiskReward: Number(minRiskReward) || 0,
        minSetupScore: Number(minSetupScore) || 0,
      };
      if (category !== 'ALL') payload.category = category;
      if (exchange !== 'ALL') payload.exchange = exchange;
      if (maxAtrPct.trim() && Number(maxAtrPct) > 0) {
        payload.maxVolatilityAtrPct = Number(maxAtrPct);
      }

      const res = await fetch('/api/scanner/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message ?? t('scan.err.exec'));
      setResult(json);
    } catch (err) {
      setError(toUserError(err, t('scan.err.run')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[var(--text-strong)] tracking-tight">{t('scan.title')}</h2>
        <p className="text-sm text-[var(--text)]/65 mt-1">
          {t('scan.subtitle', { n: instruments.length })}
        </p>
      </div>

      <ToolPurposeBanner toolKey="scanner" />

      {/* Scanner Configuration Bar */}
      <form
        onSubmit={(e) => void handleScan(e)}
        className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
      >
        <div>
          <label htmlFor="scan-category" className="block text-xs text-[var(--text)]/65 mb-1">
            {t('scan.category')}
          </label>
          <select
            id="scan-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as 'ALL' | ProductCategory)}
            className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-2 text-xs font-mono text-[var(--text-strong)]"
          >
            <option value="ALL">{t('common.all')}</option>
            <option value="AGRICULTURE">{t('scan.cat.AGRICULTURE')}</option>
            <option value="SOFT_COMMODITIES">{t('scan.cat.SOFT_COMMODITIES')}</option>
            <option value="METALS">{t('scan.cat.METALS')}</option>
            <option value="ENERGY">{t('scan.cat.ENERGY')}</option>
          </select>
        </div>

        <div>
          <label htmlFor="scan-exchange" className="block text-xs text-[var(--text)]/65 mb-1">
            {t('common.exchange')}
          </label>
          <select
            id="scan-exchange"
            value={exchange}
            onChange={(e) => setExchange(e.target.value as 'ALL' | ExchangeCode)}
            className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-2 text-xs font-mono text-[var(--text-strong)]"
          >
            <option value="ALL">{t('common.all')}</option>
            <option value="CBOT">CBOT</option>
            <option value="CME">CME</option>
            <option value="COMEX">COMEX</option>
            <option value="NYMEX">NYMEX</option>
            <option value="ICE">ICE</option>
            <option value="MXV">MXV</option>
          </select>
        </div>

        <div>
          <label htmlFor="scan-style" className="block text-xs text-[var(--text)]/65 mb-1">
            {t('scan.style')}
          </label>
          <select
            id="scan-style"
            value={style}
            onChange={(e) => setStyle(e.target.value as TradingStyle)}
            className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-2 text-xs font-mono text-[var(--text-strong)]"
          >
            <option value="SCALPING">{t('scan.style.SCALPING')}</option>
            <option value="INTRADAY">{t('scan.style.INTRADAY')}</option>
            <option value="SWING">{t('scan.style.SWING')}</option>
            <option value="POSITION">{t('scan.style.POSITION')}</option>
          </select>
        </div>

        <div>
          <label htmlFor="scan-tf" className="block text-xs text-[var(--text)]/65 mb-1">
            {t('chart.timeframe')}
          </label>
          <select
            id="scan-tf"
            value={tf}
            onChange={(e) => setTf(e.target.value as Timeframe)}
            className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-2 text-xs font-mono text-[var(--text-strong)]"
          >
            {(['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'] as Timeframe[]).map((tfo) => (
              <option key={tfo} value={tfo}>
                {tfo}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="scan-rr" className="block text-xs text-[var(--text)]/65 mb-1">
            {t('scan.minRR')}
          </label>
          <input
            id="scan-rr"
            type="number"
            step="0.1"
            min="0"
            value={minRiskReward}
            onChange={(e) => setMinRiskReward(e.target.value)}
            className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-2 text-xs font-mono text-[var(--text-strong)] tabular-nums"
          />
        </div>

        <div>
          <label htmlFor="scan-score" className="block text-xs text-[var(--text)]/65 mb-1">
            {t('scan.minScore')}
          </label>
          <input
            id="scan-score"
            type="number"
            min="0"
            max="100"
            value={minSetupScore}
            onChange={(e) => setMinSetupScore(e.target.value)}
            className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-2 text-xs font-mono text-[var(--text-strong)] tabular-nums"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent)]/90 text-white text-xs font-medium rounded-md disabled:opacity-50"
        >
          <Radar className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{loading ? t('scan.scanning') : t('scan.scan')}</span>
        </button>

        <div className="sm:col-span-2 lg:col-span-7 flex items-center gap-3 pt-1">
          <label htmlFor="scan-atr" className="text-xs text-[var(--text)]/55">
            {t('scan.maxAtr')}
          </label>
          <input
            id="scan-atr"
            type="number"
            step="0.1"
            min="0"
            placeholder={t('scan.atrPlaceholder')}
            value={maxAtrPct}
            onChange={(e) => setMaxAtrPct(e.target.value)}
            className="w-28 bg-[var(--bg)] border border-[var(--border)] rounded-md px-2.5 py-1 text-xs font-mono text-[var(--text-strong)] tabular-nums"
          />
        </div>
      </form>

      {error && (
        <div className="bg-[var(--surface)] border border-[var(--negative)]/40 rounded-lg p-4 text-xs font-mono text-[var(--negative)]">
          <ErrorNote error={error} />
        </div>
      )}

      {result && (
        <div className="space-y-6">
          <InsightBox
            insight={interpretScannerSummary(
              result.opportunities,
              result.unavailableInstruments.length,
              result.tradingStyle,
              result.timeframe,
              lang,
            )}
            testId="scan-insight"
          />
          <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-semibold text-[var(--text-strong)]">
                  {t('scan.ranked', { n: visibleOpportunities.length })}
                </h2>
                <span className="font-mono text-xs text-[var(--text)]/55">
                  {result.tradingStyle} · {result.timeframe}
                </span>
                {result.scannedAt && (
                  <span className="text-xs text-[var(--muted)]" data-testid="scan-scanned-at">{t('scan.scannedAt', { time: fmtDateTime(result.scannedAt) })}</span>
                )}
              </div>

              <div role="group" aria-label={t('trend.scanner.dirFilter')} data-testid="scanner-direction-filter" className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5">
                {(['ALL', 'LONG', 'SHORT'] as const).map((dirOpt) => (
                  <button
                    key={dirOpt}
                    type="button"
                    aria-pressed={directionFilter === dirOpt}
                    onClick={() => setDirectionFilter(dirOpt)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      directionFilter === dirOpt
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                    }`}
                  >
                    {dirOpt === 'ALL'
                      ? t('trend.scanner.dirAll')
                      : dirOpt === 'LONG'
                        ? t('trend.scanner.dirLong')
                        : t('trend.scanner.dirShort')}
                  </button>
                ))}
              </div>
            </div>

            {visibleOpportunities.length === 0 ? (
              <div className="p-6 text-xs font-mono text-[var(--text)]/65">
                {t('scan.noSetups')}
              </div>
            ) : (
              <div className="overflow-x-auto" tabIndex={0}>
                <table className="w-full text-left border-collapse min-w-[980px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/50 text-xs text-[var(--text)]/65">
                      <th className="py-2.5 px-4 font-medium">{t('chart.instrument')}</th>
                      <th className="py-2.5 px-3 font-medium">{t('sig.col.strategy')}</th>
                      <th className="py-2.5 px-3 font-medium">{t('scan.col.dir')}</th>
                      <th className="py-2.5 px-3 font-medium">{t('trend.scanner.colAlign')}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{t('sig.score')}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{t('sig.entryZone')}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{t('term.stopLoss')}</th>
                      <th className="py-2.5 px-3 font-medium text-right">R:R</th>
                      <th className="py-2.5 px-3 font-medium">{t('scan.col.quality')}</th>
                      <th className="py-2.5 px-4 font-medium text-right">{t('scan.col.action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]/70 text-xs font-mono tabular-nums">
                    {visibleOpportunities.map((opp, idx) => {
                      const baseTrend = trendBySymbol.get(opp.instrument) ?? 'unavailable';
                      const alignment: SetupTrendAlignment = classifySetupTrendAlignment(opp.direction, baseTrend);
                      const alignCls =
                        alignment === 'ALIGNED'
                          ? 'text-[var(--positive)]'
                          : alignment === 'COUNTER_TREND'
                            ? 'text-[var(--negative)]'
                            : alignment === 'SIDEWAYS'
                              ? 'text-[var(--warning)]'
                              : 'text-[var(--muted)]';
                      return (
                      <tr key={`${opp.instrument}-${opp.strategy}-${idx}`} className="hover:bg-[var(--surface-2)]/40">
                        <td className="py-2.5 px-4 text-[var(--text-strong)]">
                          {opp.instrument} <span className="text-[var(--text)]/50">({opp.exchange})</span>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text)]">{opp.strategy}</td>
                        <td
                          className={`py-2.5 px-3 font-semibold ${
                            opp.direction === 'LONG' ? 'text-[var(--positive)]' : 'text-[var(--negative)]'
                          }`}
                        >
                          {opp.direction === 'LONG' ? t('term.long') : opp.direction === 'SHORT' ? t('term.short') : opp.direction}
                        </td>
                        <td className={`py-2.5 px-3 font-sans font-semibold ${alignCls}`}>
                          {t(`trend.scanner.align.${alignment}` as 'trend.scanner.align.ALIGNED')}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[var(--text-strong)]">{opp.setupQualityScore}</td>
                        <td className="py-2.5 px-3 text-right text-[var(--text)]">
                          {opp.entryZone
                            ? `${fmtFixed(opp.entryZone[0], 2)}–${fmtFixed(opp.entryZone[1], 2)}`
                            : t('common.na')}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[var(--negative)]">
                          {opp.stopLoss !== null ? fmtFixed(opp.stopLoss, 2) : t('common.na')}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[var(--positive)]">
                          {opp.riskReward !== null ? `${fmtFixed(opp.riskReward, 2)}R` : t('common.na')}
                        </td>
                        <td className="py-2.5 px-3">
                          <DataStatusBadge status={opp.dataQuality} compact />
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openInstrumentIn(opp.instrument, 'charts')}
                            className="px-2.5 py-1 bg-[var(--surface-2)] hover:bg-[var(--accent)] border border-[var(--border)] rounded text-[11px] text-white"
                          >
                            {t('scan.chartBtn')}
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-4 space-y-2">
            <h2 className="text-sm font-semibold text-[var(--text-strong)]">
              {t('scan.skipped', { n: result.unavailableInstruments.length })}
            </h2>
            <p className="text-xs text-[var(--text)]/60">
              {t('scan.skippedNote')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
              {result.unavailableInstruments.map((u) => (
                <div
                  key={`${u.exchange}-${u.symbol}`}
                  className="bg-[var(--bg)] border border-[var(--border)] rounded px-3 py-2 text-xs font-mono"
                >
                  <span className="text-[var(--text-strong)]">{u.exchange}:{u.symbol}</span>
                  <span className="block text-[11px] text-[var(--warning)] truncate">{u.reason}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
