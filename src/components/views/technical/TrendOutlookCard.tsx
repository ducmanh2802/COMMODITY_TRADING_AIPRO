import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, HelpCircle, Minus } from 'lucide-react';
import type {
  BaseRateSet,
  ForwardStats,
  TrendLabel,
  TrendOutlookResponse,
  TrendRuleDirection,
  TrendRuleResult,
} from '../../../shared/types/analysis';
import type { MarketCandle } from '../../../shared/types/market';
import { fmtFixed, fmtNum, useT } from '../../../i18n';
import type { TKey } from '../../../i18n/vi';
import { trendReasonKey } from '../../../shared/utils/trendReason';
import { toUserError, type UserError } from '../../common/friendlyError';
import { ErrorNote } from '../../common/ErrorNote';
import { DataStatusBadge } from '../../common/DataStatusBadge';
import { DataFlagLines } from '../../common/DataFlagExplain';
import { sendAcademyIntent } from '../../common/palette/paletteBridge';
import { LESSON_TITLES } from '../learn/curriculum/meta';
import { useTerminal } from '../../../contexts/TerminalContext';
import { formatTimestampInZone } from '../../../shared/utils/time';
import { CandleChart } from '../charts/CandleChart';
import {
  RULE_ORDER,
  TREND_LESSONS,
  bandHorizons,
  bandPct,
  buildOutlookOverlays,
  gaugeFill,
  gaugeFraction,
  gaugeTone,
  pickBands,
  rangeBarGeom,
  ruleValueText,
  sharedAxis,
} from './trendOutlookHelpers';

type Load =
  | { kind: 'loading' }
  | { kind: 'empty'; reason: string | null }
  | { kind: 'error'; error: UserError }
  | { kind: 'ok'; data: TrendOutlookResponse };

const CARD = 'bg-[var(--surface)] border border-[var(--border)] rounded-lg p-4 space-y-3';
const TOGGLE =
  'min-h-10 px-3 rounded-md border text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]';

const TONE_BG = { up: 'bg-[var(--positive)]', down: 'bg-[var(--negative)]', flat: 'bg-[var(--faint)]' } as const;
const TONE_TEXT = { up: 'text-[var(--positive)]', down: 'text-[var(--negative)]', flat: 'text-[var(--muted)]', na: 'text-[var(--faint)]' } as const;

function Explain({ children, testId }: { children: ReactNode; testId?: string }) {
  const t = useT();
  return (
    <details className="text-xs text-[var(--text)]/75" data-testid={testId}>
      <summary className="cursor-pointer select-none min-h-10 inline-flex items-center text-[var(--accent-text)]">
        {t('tro.details')}
      </summary>
      <div className="mt-1 space-y-2 leading-relaxed">{children}</div>
    </details>
  );
}

function DirIcon({ dir }: { dir: TrendRuleDirection }) {
  const cls = `w-4 h-4 shrink-0 ${TONE_TEXT[dir]}`;
  if (dir === 'up') return <ArrowUp className={cls} aria-hidden="true" />;
  if (dir === 'down') return <ArrowDown className={cls} aria-hidden="true" />;
  if (dir === 'flat') return <Minus className={cls} aria-hidden="true" />;
  return <HelpCircle className={cls} aria-hidden="true" />;
}

function LessonLinks({ ids }: { ids: { id: string; label: TKey }[] }) {
  const t = useT();
  const { setActiveModule } = useTerminal();
  const shown = ids.filter((l) => LESSON_TITLES.has(l.id));
  if (shown.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 pt-1">
      <span className="text-[var(--muted)]">{t('tro.lessons')}:</span>
      {shown.map((l) => (
        <button
          key={l.id}
          type="button"
          onClick={() => {
            sendAcademyIntent({ lessonId: l.id });
            setActiveModule('learn');
          }}
          className="min-h-10 px-2.5 rounded-md border border-[var(--border)] hover:border-[var(--accent)] text-[var(--accent-text)]"
        >
          {t(l.label)}
        </button>
      ))}
    </p>
  );
}

function pctStr(v: number | null, digits = 1): string {
  return v === null ? '–' : `${v > 0 ? '+' : ''}${fmtFixed(v, digits)}%`;
}

function Gauge({ vote }: { vote: NonNullable<TrendOutlookResponse['outlook']['vote']> }) {
  const t = useT();
  const frac = gaugeFraction(vote.score, vote.availableRules);
  const tone = gaugeTone(vote.score);
  const fill = gaugeFill(frac);
  const n = vote.availableRules;
  const score = `${vote.score > 0 ? '+' : ''}${vote.score}`;
  const label = t(`tro.label.${vote.label}` as TKey);
  return (
    <div className="space-y-2" data-testid="tro-gauge">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className={`text-2xl font-semibold ${tone === 'flat' ? 'text-[var(--text-strong)]' : TONE_TEXT[tone]}`} data-testid="tro-label">
          {t('tro.gauge.result', { label, strength: t(`tro.strength.${vote.strength}` as TKey) })}
        </p>
        <p className="text-xs font-mono tabular-nums text-[var(--muted)]">{t('tro.gauge.score', { score, n })}</p>
      </div>
      <div
        role="meter"
        aria-label={t('tro.gauge.aria', { score, n })}
        aria-valuemin={-n}
        aria-valuemax={n}
        aria-valuenow={vote.score}
        className="relative h-3 rounded-full bg-[var(--border)]/60 overflow-hidden"
      >
        <div className={`absolute top-0 h-full ${TONE_BG[tone]}`} style={{ left: `${fill.leftPct}%`, width: `${fill.widthPct}%` }} />
        <div className="absolute top-0 h-full w-px bg-[var(--text)]/50" style={{ left: '50%' }} />
      </div>
      <div className="flex justify-between text-[11px] text-[var(--muted)]" aria-hidden="true">
        <span>{t('tro.gauge.down')} -{n}</span>
        <span>0</span>
        <span>{t('tro.gauge.up')} +{n}</span>
      </div>
      <p className="text-xs text-[var(--text)]/70">{t('tro.vote.counts', { ups: vote.ups, downs: vote.downs, flats: vote.flats })}</p>
      <Explain testId="tro-explain-vote">
        <p>{t('tro.vote.explain')}</p>
      </Explain>
    </div>
  );
}

function RuleChips({ rules }: { rules: TrendRuleResult[] }) {
  const t = useT();
  const byId = new Map(rules.map((r) => [r.id, r]));
  return (
    <div className="space-y-2" data-testid="tro-rules">
      <h4 className="text-xs font-semibold text-[var(--text-strong)]">{t('tro.rules.title')}</h4>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {RULE_ORDER.map((id) => {
          const r = byId.get(id) ?? { id, direction: 'na' as const, value: null };
          const name = t(`tro.rule.${id}` as TKey);
          const dirText = t(`tro.rule.${r.direction}` as TKey);
          const val = ruleValueText(id, r.value);
          return (
            <li
              key={id}
              data-testid={`tro-rule-${id}`}
              data-dir={r.direction}
              aria-label={t('tro.rule.aria', { name, dir: dirText, value: val ? `, ${val}` : '' })}
              className="min-h-10 flex items-center gap-2 rounded-md border border-[var(--border)] px-2.5 py-1.5"
            >
              <DirIcon dir={r.direction} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-[var(--text-strong)] truncate">{name}</span>
                <span className="block text-[11px] font-mono tabular-nums text-[var(--muted)]">
                  {r.direction === 'na' ? t('tro.rule.na') : `${dirText}${val ? ` · ${val}` : ''}`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <Explain testId="tro-explain-rules">
        <p>{t('tro.rules.explain')}</p>
        <LessonLinks ids={[{ id: TREND_LESSONS.trend, label: 'tro.lesson.trend' }]} />
      </Explain>
    </div>
  );
}

function StatRow({ label, s, axis, accent }: { label: string; s: ForwardStats; axis: { min: number; max: number } | null; accent: boolean }) {
  const t = useT();
  const geom = rangeBarGeom(s, axis);
  const enough = s.n > 0 && s.pctUp !== null && geom !== null;
  return (
    <div className="space-y-1" data-testid={accent ? 'tro-stat-now' : 'tro-stat-normal'} data-n={s.n}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="font-medium text-[var(--text-strong)]">{label}</span>
        <span className="font-mono tabular-nums text-[var(--muted)]">{t('tro.base.n', { n: fmtNum(s.n) })}</span>
      </div>
      {enough ? (
        <>
          <p className="text-xs font-mono tabular-nums text-[var(--text)]">
            {t('tro.base.pctUp', { pct: fmtFixed(s.pctUp, 0) })} · {t('tro.base.median', { pct: pctStr(s.medianPct) })}
          </p>
          <div
            role="img"
            aria-label={t('tro.base.rangeLabel', { lo: pctStr(s.p10Pct), hi: pctStr(s.p90Pct) })}
            className="relative h-3 rounded-full bg-[var(--border)]/50"
          >
            <div
              className={`absolute top-0 h-full rounded-full ${accent ? 'bg-[var(--accent)]/60' : 'bg-[var(--faint)]/70'}`}
              style={{ left: `${geom.leftPct}%`, width: `${geom.widthPct}%` }}
            />
            <div className="absolute top-[-2px] h-4 w-px bg-[var(--text)]/60" style={{ left: `${geom.zeroPct}%` }} />
            <div className="absolute top-0 h-full w-1 rounded bg-[var(--text-strong)]" style={{ left: `calc(${geom.medianPct}% - 2px)` }} />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[var(--muted)]">
            {t('tro.base.rangeLabel', { lo: pctStr(s.p10Pct), hi: pctStr(s.p90Pct) })}
          </p>
        </>
      ) : (
        <p className="text-xs text-[var(--muted)]">{t('tro.base.noData')}</p>
      )}
      {s.lowSample && (
        <p role="note" data-testid="tro-low-sample" className="text-xs text-[var(--warning)]">
          {t('tro.base.lowSample')}
        </p>
      )}
    </div>
  );
}

function BaseRates({ outlook }: { outlook: NonNullable<TrendOutlookResponse['outlook']['baseRates']> }) {
  const t = useT();
  const sets: { h: 5 | 20; key: keyof BaseRateSet }[] = [
    { h: 5, key: 'h5' },
    { h: 20, key: 'h20' },
  ];
  return (
    <div className="space-y-3" data-testid="tro-base">
      <h4 className="text-xs font-semibold text-[var(--text-strong)]">{t('tro.base.title')}</h4>
      <p className="text-xs text-[var(--text)]/70">{t('tro.base.lead', { bucket: t(`tro.label.${outlook.bucket}` as TKey) })}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {sets.map(({ h, key }) => {
          const now = outlook.conditional[key];
          const normal = outlook.unconditional[key];
          const axis = sharedAxis([now, normal]);
          return (
            <div key={key} className="rounded-md border border-[var(--border)] p-3 space-y-3" data-testid={`tro-base-${key}`}>
              <p className="text-xs font-semibold text-[var(--text-strong)]">{t('tro.base.horizon', { h })}</p>
              <StatRow label={t('tro.base.now')} s={now} axis={axis} accent />
              <StatRow label={t('tro.base.normal')} s={normal} axis={axis} accent={false} />
            </div>
          );
        })}
      </div>
      <ul className="text-xs text-[var(--text)]/75 space-y-1 list-disc pl-4" data-testid="tro-base-notes">
        {outlook.inSampleOnly && <li>{t('tro.base.noteInSample')}</li>}
        {outlook.overlappingWindows && <li>{t('tro.base.noteOverlap')}</li>}
      </ul>
      <Explain testId="tro-explain-base">
        <p>{t('tro.base.explain', { h5: 5, h20: 20 })}</p>
        <LessonLinks
          ids={[
            { id: TREND_LESSONS.overfit, label: 'tro.lesson.overfit' },
            { id: TREND_LESSONS.seasonal, label: 'tro.lesson.seasonal' },
          ]}
        />
      </Explain>
    </div>
  );
}

function RollCheck({
  rc,
  labelNow,
}: {
  rc: NonNullable<TrendOutlookResponse['outlook']['rollCheck']>;
  labelNow: TrendLabel;
}) {
  const t = useT();
  const sum = rc.gaps.reduce((a, g) => a + g.returnPct, 0);
  const adj = rc.adjustedBaseRates?.conditional.h20;
  const adjNormal = rc.adjustedBaseRates?.unconditional.h20;
  const fmtPct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${fmtFixed(v, 0)}%`);
  return (
    <div className="rounded-md border border-[var(--border)] p-3 space-y-2 text-xs" data-testid="tro-roll">
      <h4 className="font-semibold text-[var(--text-strong)]">{t('tro.roll.title')}</h4>
      {rc.applied ? (
        <>
          <p className="text-[var(--text)]/85">{t('tro.roll.found', { n: rc.gaps.length, sum: pctStr(sum) })}</p>
          {adj && <p className="text-[var(--text)]/85">{t('tro.roll.adjusted', { now: fmtPct(adj.pctUp), normal: fmtPct(adjNormal?.pctUp) })}</p>}
          {rc.headlineAdjusted && rc.rawLabel && (
            <p className="text-[var(--text)]/85" data-testid="tro-roll-raw">
              {t('tro.roll.headline', { raw: t(`tro.label.${rc.rawLabel}` as TKey) })}
            </p>
          )}
          {!rc.headlineAdjusted && rc.adjustedLabel && rc.adjustedLabel !== labelNow && (
            <p className="text-[var(--warning)]">{t('tro.roll.labelChanged', { label: t(`tro.label.${rc.adjustedLabel}` as TKey) })}</p>
          )}
          <p className="text-[var(--warning)]">{t('tro.roll.estimate')}</p>
        </>
      ) : (
        <p className="text-[var(--text)]/85">{t('tro.roll.none', { rolls: rc.rollsInRange })}</p>
      )}
      <Explain testId="tro-explain-roll">
        <p>
          {t('tro.roll.explain', {
            w: rc.windowBars,
            z: rc.zThreshold,
            conc: rc.concentration === null ? '–' : fmtFixed(rc.concentration, 1),
          })}
        </p>
      </Explain>
    </div>
  );
}

function ExpectedRange({ outlook, candles, timeframe }: { outlook: TrendOutlookResponse['outlook']; candles: MarketCandle[]; timeframe: string }) {
  const t = useT();
  const range = outlook.expectedRange;
  const horizons = useMemo(() => bandHorizons(range), [range]);
  const [h, setH] = useState<number | null>(null);
  const [source, setSource] = useState<'atr' | 'realized'>('atr');
  const horizon = h !== null && horizons.includes(h) ? h : (horizons[0] ?? 5);
  const band = pickBands(range, source, horizon);
  const labels = useMemo(
    () => ({
      sigma1: t('tro.range.sigma1'),
      sigma2: t('tro.range.sigma2'),
      swingHigh: t('tro.range.swingHigh'),
      swingLow: t('tro.range.swingLow'),
      pivot: t('tro.range.pivot'),
    }),
    [t],
  );
  const closed = useMemo(() => candles.filter((c) => c.isComplete), [candles]);
  const overlays = useMemo(
    () => buildOutlookOverlays(closed.map((c) => c.timestamp), band, outlook.keyLevels, labels),
    [closed, band, outlook.keyLevels, labels],
  );
  const center = range?.center ?? null;
  const price = (v: number) => fmtFixed(v, 2);

  return (
    <div className="space-y-3" data-testid="tro-range">
      <h4 className="text-xs font-semibold text-[var(--text-strong)]">{t('tro.range.title')}</h4>
      <p role="note" className="text-xs font-medium text-[var(--text-strong)] rounded-md bg-[var(--accent-soft)] px-3 py-2" data-testid="tro-range-disclaimer">
        {t('tro.range.disclaimer')}
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('tro.range.title')}>
        {horizons.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={x === horizon}
            onClick={() => setH(x)}
            className={`${TOGGLE} ${x === horizon ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]' : 'border-[var(--border)] text-[var(--text)]'}`}
          >
            {t('tro.range.horizon', { h: x })}
          </button>
        ))}
        <span className="w-px bg-[var(--border)] mx-1" aria-hidden="true" />
        {(['atr', 'realized'] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === source}
            disabled={s === 'realized' && !range?.realizedBands}
            onClick={() => setSource(s)}
            className={`${TOGGLE} disabled:opacity-50 ${s === source ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]' : 'border-[var(--border)] text-[var(--text)]'}`}
          >
            {t(s === 'atr' ? 'tro.range.srcAtr' : 'tro.range.srcRealized')}
          </button>
        ))}
      </div>

      {band && center !== null ? (
        <p className="text-xs text-[var(--text)]" data-testid="tro-range-text">
          {t('tro.range.text', {
            h: horizon,
            lo1: price(band.sigma1Low),
            hi1: price(band.sigma1High),
            p1lo: pctStr(bandPct(center, band.sigma1Low)),
            p1hi: pctStr(bandPct(center, band.sigma1High)),
            lo2: price(band.sigma2Low),
            hi2: price(band.sigma2High),
          })}{' '}
          <span className="text-[var(--muted)]">{t('tro.range.center', { price: price(center) })}</span>
        </p>
      ) : (
        <p className="text-xs text-[var(--muted)]">{t('tro.range.na')}</p>
      )}

      {closed.length > 1 && (
        <div role="group" aria-label={t('tro.range.chartAria')} data-testid="tro-chart" className="min-w-0 overflow-hidden">
          <CandleChart candles={closed.slice(-160)} timeframe={timeframe} overlays={overlays} lowerPane={null} showVolume={false} annotations={false} />
        </div>
      )}

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--muted)]" aria-label={t('tro.range.levels')}>
        <li><span className="text-[var(--accent-text)]">━</span> {t('tro.range.sigma1')} ({t('tro.range.sigma1Hint')})</li>
        <li>━ {t('tro.range.sigma2')} ({t('tro.range.sigma2Hint')})</li>
        {outlook.keyLevels?.lastSwingHigh && (
          <li><span className="text-[var(--negative)]">━</span> {t('tro.range.swingHigh')} {price(outlook.keyLevels.lastSwingHigh.price)}</li>
        )}
        {outlook.keyLevels?.lastSwingLow && (
          <li><span className="text-[var(--positive)]">━</span> {t('tro.range.swingLow')} {price(outlook.keyLevels.lastSwingLow.price)}</li>
        )}
        {outlook.keyLevels?.pivots && (
          <li><span className="text-[var(--warning)]">━</span> {t('tro.range.pivot')} {price(outlook.keyLevels.pivots.pivot)}</li>
        )}
      </ul>

      <Explain testId="tro-explain-range">
        <p>{t('tro.range.explain', { h5: 5, h20: 20 })}</p>
        <LessonLinks ids={[{ id: TREND_LESSONS.atr, label: 'tro.lesson.atr' }]} />
      </Explain>
    </div>
  );
}

interface Props {
  symbol: string;
  timeframe: string;
  candles: MarketCandle[];
  /** Changes when imported data changes, to refetch. */
  reloadKey?: number;
}

/** Top card of the Technical view: trend vote gauge, historical base rates, expected range, honesty box. */
export function TrendOutlookCard({ symbol, timeframe, candles, reloadKey = 0 }: Props) {
  const t = useT();
  const { setActiveModule } = useTerminal();
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    (async () => {
      try {
        const res = await fetch(
          `/api/analysis/trend-outlook?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`,
          { signal: ctrl.signal },
        );
        if (res.status === 422) {
          const body = await res.json().catch(() => null);
          if (!cancelled) setState({ kind: 'empty', reason: body?.reasonCode ?? null });
          return;
        }
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { httpStatus: res.status });
        const data = (await res.json()) as TrendOutlookResponse;
        if (!data?.outlook?.vote) {
          if (!cancelled) setState({ kind: 'empty', reason: data?.outlook?.reasonCode ?? null });
          return;
        }
        if (!cancelled) setState({ kind: 'ok', data });
      } catch (err) {
        if (!cancelled && !ctrl.signal.aborted) setState({ kind: 'error', error: toUserError(err, t('tro.err.load')) });
      }
    })();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [symbol, timeframe, reloadKey, attempt, t]);

  const outlook = state.kind === 'ok' ? state.data.outlook : null;

  return (
    <section className={CARD} aria-labelledby="tro-heading" data-testid="trend-outlook">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-[var(--border)] pb-2">
        <div>
          <h3 id="tro-heading" className="text-base font-semibold text-[var(--text-strong)]">{t('tro.title')}</h3>
          <p className="text-xs text-[var(--text)]/65 mt-0.5">{t('tro.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0" data-testid="tro-status">
          <DataStatusBadge status={outlook?.status ?? 'UNAVAILABLE'} />
          {state.kind === 'ok' && state.data.source && (
            <span className="text-[11px] text-[var(--muted)]">{t('tro.source', { source: state.data.source })}</span>
          )}
          {outlook?.lastTimestamp && (
            <span className="text-[11px] font-mono text-[var(--muted)]">
              {t('tro.asOf', { date: formatTimestampInZone(outlook.lastTimestamp, 'Asia/Ho_Chi_Minh') })}
            </span>
          )}
        </div>
      </div>

      <Explain testId="tro-explain-flags">
        <DataFlagLines flags={{ status: outlook?.status ?? 'UNAVAILABLE', sourceQuality: state.kind === 'ok' && /yahoo/i.test(state.data.source ?? '') ? 'UNOFFICIAL' : null }} testId="tro-flag-lines" />
      </Explain>

      {state.kind === 'loading' && (
        <p role="status" className="text-xs font-mono text-[var(--text)]/60 py-4 text-center" data-testid="tro-loading">
          {t('tro.loading')}
        </p>
      )}

      {state.kind === 'empty' && (
        <div className="py-4 text-center space-y-2" data-testid="tro-empty">
          <p className="text-sm font-semibold text-[var(--text-strong)]">{t('tro.empty.title')}</p>
          <p className="text-xs text-[var(--text)]/70">{state.reason ? t(trendReasonKey(state.reason) as TKey) : t('tro.empty.hint')}</p>
          {state.reason && <p className="text-xs text-[var(--text)]/70">{t('tro.empty.hint')}</p>}
          <button
            type="button"
            onClick={() => setActiveModule('charts')}
            className="min-h-10 px-3.5 bg-[var(--accent)] hover:bg-[var(--accent)]/90 text-white text-xs font-medium rounded-md"
          >
            {t('tro.empty.cta')}
          </button>
        </div>
      )}

      {state.kind === 'error' && (
        <div data-testid="tro-error" className="py-2">
          <ErrorNote error={state.error} onRetry={() => setAttempt((a) => a + 1)} className="text-[var(--negative)]" />
        </div>
      )}

      {outlook && outlook.vote && (
        <div className="space-y-5">
          <Gauge vote={outlook.vote} />
          <RuleChips rules={outlook.vote.rules} />
          {outlook.baseRates && <BaseRates outlook={outlook.baseRates} />}
          {outlook.liveRollGap && (
            <p role="note" data-testid="tro-live-roll" className="text-xs rounded-md border border-[var(--warning)]/50 bg-[var(--warning)]/10 px-3 py-2 text-[var(--text-strong)]">
              {t('tro.live.note', {
                date: outlook.liveRollGap.rollDate,
                pct: pctStr(outlook.liveRollGap.diffPct),
                last: fmtFixed(outlook.liveRollGap.lastClose, 2),
                quote: fmtFixed(outlook.liveRollGap.quotePrice, 2),
              })}
            </p>
          )}
          {outlook.rollCheck && (
            <RollCheck rc={outlook.rollCheck} labelNow={outlook.vote.label} />
          )}
          {outlook.expectedRange && <ExpectedRange outlook={outlook} candles={candles} timeframe={timeframe} />}
        </div>
      )}

      <p
        role="note"
        data-testid="tro-honesty"
        className="text-xs font-medium text-[var(--text-strong)] rounded-md border border-[var(--warning)]/50 bg-[var(--warning)]/10 px-3 py-2"
      >
        {t('tro.honesty')}
      </p>
    </section>
  );
}
