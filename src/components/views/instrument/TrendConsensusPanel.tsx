import { AlertTriangle, CheckCircle2, Compass, HelpCircle, Minus, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import { fmtFixed, useI18n } from '../../../i18n';
import type { TrendConsensusResult, TrendPillarTone } from '../../../shared/utils/marketTrendEngine';
import type { TrendDirection } from '../../../shared/utils/trendDirection';
import { CyclePhaseBadge } from '../../common/CyclePhaseBadge';
import { Card } from '../../ui/Card';

interface TrendConsensusPanelProps {
  consensus: TrendConsensusResult;
  decimals?: number;
}

const DIRECTION_STYLE: Record<
  TrendDirection,
  { border: string; text: string; bg: string; icon: typeof TrendingUp }
> = {
  up: {
    border: 'border-[var(--positive)]/40',
    text: 'text-[var(--positive)]',
    bg: 'bg-[var(--positive)]/10',
    icon: TrendingUp,
  },
  down: {
    border: 'border-[var(--negative)]/40',
    text: 'text-[var(--negative)]',
    bg: 'bg-[var(--negative)]/10',
    icon: TrendingDown,
  },
  flat: {
    border: 'border-[var(--warning)]/40',
    text: 'text-[var(--warning)]',
    bg: 'bg-[var(--warning)]/10',
    icon: Minus,
  },
  unavailable: {
    border: 'border-[var(--border)]',
    text: 'text-[var(--muted)]',
    bg: 'bg-[var(--surface-2)]',
    icon: HelpCircle,
  },
};

const PILLAR_TONE: Record<TrendPillarTone, string> = {
  positive: 'border-[var(--positive)]/35 text-[var(--positive)]',
  negative: 'border-[var(--negative)]/35 text-[var(--negative)]',
  warning: 'border-[var(--warning)]/40 text-[var(--warning)]',
  neutral: 'border-[var(--border)] text-[var(--muted)]',
};

export function TrendConsensusPanel({ consensus, decimals = 2 }: TrendConsensusPanelProps) {
  const { t, lang } = useI18n();
  const isVi = lang !== 'en';
  const dirStyle = DIRECTION_STYLE[consensus.direction];
  const VerdictIcon = dirStyle.icon;

  return (
    <Card as="section" aria-label={t('trend.consensus.title')} className="space-y-4" data-testid="trend-consensus-panel">
      {/* Header & Standardized Verdict */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            <Compass className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>{t('trend.consensus.title')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-bold ${dirStyle.border} ${dirStyle.bg} ${dirStyle.text}`}>
              <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isVi ? consensus.labelVi : consensus.labelEn}</span>
            </span>
            {consensus.availableTimeframes > 0 && (
              <span className="text-xs font-medium text-[var(--muted)] tabular-nums">
                {t('trend.consensus.aligned', { a: consensus.alignedCount, b: consensus.availableTimeframes })}
              </span>
            )}
            {consensus.hasMtfConflict && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--warning)]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {t('trend.consensus.conflict')}
              </span>
            )}
          </div>
        </div>

        {consensus.clarityScore !== null && (
          <div className="shrink-0 sm:text-right">
            <div className="text-[11px] text-[var(--muted)]">{t('trend.consensus.clarity')}</div>
            <div className="flex items-center gap-2 sm:justify-end">
              <div className="w-24 h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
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
              <span className="text-sm font-bold tabular-nums text-[var(--text-strong)]">
                {consensus.clarityScore}/100
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Headline & Plain-Language Research Takeaway */}
      <div className="space-y-1">
        <p className="text-sm font-semibold text-[var(--text-strong)] leading-snug">
          {isVi ? consensus.headlineVi : consensus.headlineEn}
        </p>
        <p className="text-xs text-[var(--text)]/80 leading-relaxed">
          {isVi ? consensus.guidanceVi : consensus.guidanceEn}
        </p>
      </div>

      {/* 4-Timeframe Matrix: Monthly, Weekly, Daily, H4 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {consensus.timeframeReadings.map((tf) => {
          const st = DIRECTION_STYLE[tf.direction];
          const Icon = st.icon;
          return (
            <div
              key={tf.timeframe}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-1.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[var(--muted)] truncate">
                  {t(`trend.consensus.tf.${tf.timeframe}` as 'trend.consensus.tf.DAILY')}
                </span>
                {tf.rsi14 !== null && (
                  <span className="text-[11px] font-mono tabular-nums text-[var(--muted)]">
                    RSI {fmtFixed(tf.rsi14, 0)}
                  </span>
                )}
              </div>
              <div className={`flex items-center gap-1.5 text-xs font-bold ${st.text}`}>
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t(`trend.consensus.dir.${tf.direction}` as 'trend.consensus.dir.up')}</span>
              </div>
              {tf.available && tf.phase !== 'DATA_UNAVAILABLE' && (
                <div className="pt-0.5">
                  <CyclePhaseBadge phase={tf.phase} compact />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 5 Analytical Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
        {consensus.pillars.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/40 p-2.5 space-y-1 min-w-0"
          >
            <div className="text-[11px] font-medium text-[var(--muted)] truncate">
              {isVi ? p.labelVi : p.labelEn}
            </div>
            <div className={`inline-flex items-center gap-1 text-xs font-semibold ${PILLAR_TONE[p.tone].split(' ')[1]}`}>
              {p.tone === 'positive' || p.tone === 'negative' ? (
                <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : p.tone === 'warning' ? (
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : null}
              <span className="truncate">{isVi ? p.statusVi : p.statusEn}</span>
            </div>
            <p className="text-[11px] text-[var(--text)]/75 leading-relaxed">
              {isVi ? p.detailVi : p.detailEn}
            </p>
          </div>
        ))}
      </div>

      {/* Key Support / Resistance / Invalidation Levels */}
      {(consensus.levels.support !== null ||
        consensus.levels.resistance !== null ||
        consensus.levels.bullishInvalidation !== null ||
        consensus.levels.bearishInvalidation !== null) && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-strong)]">
            <ShieldAlert className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            {t('trend.consensus.levelsTitle')}:
          </span>
          {consensus.levels.support !== null && (
            <span className="tabular-nums">
              <span className="text-[var(--muted)]">{t('trend.consensus.support')}: </span>
              <strong className="text-[var(--positive)]">{fmtFixed(consensus.levels.support, decimals)}</strong>
            </span>
          )}
          {consensus.levels.resistance !== null && (
            <span className="tabular-nums">
              <span className="text-[var(--muted)]">{t('trend.consensus.resistance')}: </span>
              <strong className="text-[var(--negative)]">{fmtFixed(consensus.levels.resistance, decimals)}</strong>
            </span>
          )}
          {consensus.levels.bullishInvalidation !== null && (
            <span className="tabular-nums">
              <span className="text-[var(--muted)]">{t('trend.consensus.invBull')}: </span>
              <strong className="text-[var(--warning)]">{fmtFixed(consensus.levels.bullishInvalidation, decimals)}</strong>
            </span>
          )}
          {consensus.levels.bearishInvalidation !== null && (
            <span className="tabular-nums">
              <span className="text-[var(--muted)]">{t('trend.consensus.invBear')}: </span>
              <strong className="text-[var(--warning)]">{fmtFixed(consensus.levels.bearishInvalidation, decimals)}</strong>
            </span>
          )}
        </div>
      )}

      <p className="text-[11px] text-[var(--faint)]">{t('trend.consensus.disclaimer')}</p>
    </Card>
  );
}
