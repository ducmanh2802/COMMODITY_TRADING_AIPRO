import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { TrendCounts } from '../../shared/utils/trendDirection';

interface MarketTrendBreadthBarProps {
  counts: TrendCounts;
  compact?: boolean;
  className?: string;
}

/**
 * Calm, color-blind safe horizontal breadth meter summarizing how many instruments
 * are currently bullish (blue), sideways (muted), and bearish (apricot).
 */
export function MarketTrendBreadthBar({ counts, compact = false, className = '' }: MarketTrendBreadthBarProps) {
  const { t } = useI18n();
  const analyzed = counts.up + counts.down + counts.flat;
  const unavailable = Math.max(0, counts.all - analyzed);

  if (counts.all === 0) return null;

  const denom = analyzed > 0 ? analyzed : 1;
  const upPct = analyzed > 0 ? (counts.up / denom) * 100 : 0;
  const flatPct = analyzed > 0 ? (counts.flat / denom) * 100 : 0;
  const downPct = analyzed > 0 ? (counts.down / denom) * 100 : 0;

  return (
    <div
      className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] ${compact ? 'px-3 py-2' : 'p-3.5'} space-y-2 ${className}`}
      aria-label={t('trend.breadth.title')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--text-strong)]" title={t('trend.breadth.basis')}>
          {t('trend.breadth.title')}
        </span>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1 font-medium text-[var(--positive)]">
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            {t('trend.breadth.up', { n: counts.up })}
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--muted)]">
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            {t('trend.breadth.flat', { n: counts.flat })}
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-[var(--negative)]">
            <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
            {t('trend.breadth.down', { n: counts.down })}
          </span>
          {unavailable > 0 && (
            <span className="text-[11px] text-[var(--faint)]">
              · {t('trend.breadth.unavailable', { n: unavailable })}
            </span>
          )}
        </div>
      </div>

      {analyzed > 0 && (
        <div
          className="flex h-2 w-full gap-0.5 rounded-[4px] overflow-hidden bg-[var(--surface-2)]"
          role="img"
          aria-label={`${counts.up} ↑ · ${counts.flat} → · ${counts.down} ↓`}
        >
          {counts.up > 0 && (
            <div
              className="bg-[var(--positive)] transition-all duration-300"
              style={{ width: `${upPct}%` }}
              title={t('trend.breadth.up', { n: counts.up })}
            />
          )}
          {counts.flat > 0 && (
            <div
              className="bg-[var(--div-mid)] transition-all duration-300"
              style={{ width: `${flatPct}%` }}
              title={t('trend.breadth.flat', { n: counts.flat })}
            />
          )}
          {counts.down > 0 && (
            <div
              className="bg-[var(--negative)] transition-all duration-300"
              style={{ width: `${downPct}%` }}
              title={t('trend.breadth.down', { n: counts.down })}
            />
          )}
        </div>
      )}
    </div>
  );
}
