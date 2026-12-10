/**
 * Beginner page header block for the data health view: summary strip, one card per provider, short in-app guide.
 * Reads providers (GET /api/providers/health) and the data health report (GET /api/data/health-report) from TerminalContext.
 * Soft palette tokens only; cards stack on mobile.
 */
import { CircleAlert, CircleCheck, CircleDashed, CirclePause } from 'lucide-react';
import { useTerminal } from '../../../contexts/TerminalContext';
import { hasKey, useT, type TFunction, type TKey } from '../../../i18n';
import { formatTimestampInZone } from '../../../shared/utils/time';
import {
  candlesStoredFor,
  lastSyncIso,
  providerUiStatus,
  relativeTime,
  summarizeHealth,
  translateProviderMessage,
  type ProviderHealthRow,
  type ProviderUiStatus,
} from './providerHealthModel';

const TONE: Record<ProviderUiStatus, string> = {
  RUNNING: 'text-[var(--accent-text)] border-[var(--accent)]/40',
  ERROR: 'text-[var(--negative)] border-[var(--negative)]/40',
  UNCONFIGURED: 'text-[var(--text)]/70 border-[var(--border)]',
  PAUSED: 'text-[var(--warning)] border-[var(--warning)]/40',
};
const ICON = { RUNNING: CircleCheck, ERROR: CircleAlert, UNCONFIGURED: CircleDashed, PAUSED: CirclePause } as const;

function absVn(iso: string | null | undefined, t: TFunction): string | null {
  if (!iso) return null;
  const s = formatTimestampInZone(iso, 'Asia/Ho_Chi_Minh');
  return s === 'INVALID_TIMESTAMP' || s === 'NO_TIMESTAMP' ? null : t('dh2.vnTime', { time: s });
}

function relText(iso: string | null | undefined, now: number, t: TFunction): string | null {
  const r = relativeTime(iso, now);
  return r ? t(r.key, { n: r.n }) : null;
}

export function ProviderHealthSection() {
  const { providers: baseProviders, dataHealthReport, datasets, loading } = useTerminal();
  const providers = baseProviders as ProviderHealthRow[];
  const t = useT();
  const now = Date.now();
  const summary = summarizeHealth(providers, dataHealthReport?.commodities ?? []);
  const limitedList = (syms: string[]) => syms.join(', ');
  const hasLimited = summary.unofficialSymbols.length + summary.monthlySymbols.length > 0;
  const newestAbs = absVn(summary.newestPriceAt, t);
  const newestRel = relText(summary.newestPriceAt, now, t);

  return (
    <section aria-labelledby="dh2-title" data-testid="dh2-section" className="space-y-4">
      <div>
        <h2 id="dh2-title" className="text-xl font-semibold text-[var(--text-strong)] tracking-tight">{t('dh2.title')}</h2>
        <p className="text-sm text-[var(--text)]/65 mt-1">{t('dh2.sub')}</p>
      </div>

      <dl aria-label={t('dh2.sumAria')} data-testid="dh2-summary" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3">
          <dt className="text-xs text-[var(--text)]/60">{t('dh2.sum.working')}</dt>
          <dd className="text-lg font-semibold text-[var(--text-strong)] tabular-nums" data-testid="dh2-working">
            {providers.length > 0 ? t('dh2.sum.workingVal', { n: summary.working, total: summary.total }) : '—'}
          </dd>
          {summary.optionalUnconfigured > 0 && (
            <p className="mt-0.5 text-xs text-[var(--text)]/60" data-testid="dh2-optional">
              {t('err2.healthOptional', { n: summary.optionalUnconfigured })}
            </p>
          )}
        </div>
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3">
          <dt className="text-xs text-[var(--text)]/60">{t('dh2.sum.newest')}</dt>
          <dd className="text-sm font-medium text-[var(--text-strong)]" data-testid="dh2-newest">
            {newestAbs ? (
              <>
                <span className="tabular-nums">{newestAbs}</span>
                {newestRel && <span className="block text-xs font-normal text-[var(--text)]/60">{newestRel}</span>}
              </>
            ) : (
              t('dh2.sum.newestNone')
            )}
          </dd>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3">
          <dt className="text-xs text-[var(--text)]/60">{t('dh2.sum.limited')}</dt>
          <dd className="text-xs text-[var(--text)]/80 space-y-0.5" data-testid="dh2-limited">
            {hasLimited ? (
              <>
                {summary.unofficialSymbols.length > 0 && <span className="block text-[var(--warning)]">{t('dh2.sum.unofficial', { list: limitedList(summary.unofficialSymbols) })}</span>}
                {summary.monthlySymbols.length > 0 && <span className="block">{t('dh2.sum.monthly', { list: limitedList(summary.monthlySymbols) })}</span>}
              </>
            ) : (
              t('dh2.sum.limitedNone')
            )}
          </dd>
        </div>
      </dl>

      {providers.length === 0 ? (
        <p className="text-sm text-[var(--text)]/65 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-4" role="status">
          {loading ? t('dh2.loading') : t('dh2.empty')}
        </p>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3" data-testid="dh2-cards">
          {providers.map((p) => {
            const status = providerUiStatus(p);
            const Icon = ICON[status];
            const provKey = `dh2.prov.${p.providerId}`;
            const provides = t(hasKey(provKey) ? (provKey as TKey) : 'dh2.prov.unknown');
            const last = lastSyncIso(p);
            const lastAbs = absVn(last, t);
            const lastRel = relText(last, now, t);
            const nextAbs = absVn(p.nextAutoSyncAt, t);
            const nextRel = relText(p.nextAutoSyncAt, now, t);
            const rawMsg = p.lastResult?.message || p.lastError || p.message || null;
            const tr = translateProviderMessage(p.lastResult?.message ?? p.lastError ?? p.message);
            const trText = tr
              ? t(tr.key as 'dh2.msg.noKey', tr.params)
              : rawMsg
                ? t(status === 'ERROR' || status === 'PAUSED' ? 'dh2.msg.unknownErr' : 'dh2.msg.unknownOk')
                : null;
            const candles = candlesStoredFor(datasets, p.providerId);
            return (
              <li
                key={p.providerId}
                data-testid={`dh2-card-${p.providerId}`}
                data-status={status}
                className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-3 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-[var(--text-strong)] break-words">{p.name}</h3>
                    {p.sourceQuality === 'UNOFFICIAL' && <p className="text-[11px] text-[var(--warning)]">{t('dh2.card.unofficialNote')}</p>}
                  </div>
                  <span
                    data-testid={`dh2-status-${p.providerId}`}
                    className={`inline-flex items-center gap-1.5 shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${TONE[status]}`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {t(`dh2.status.${status}`)}
                  </span>
                </div>

                <p className="text-xs text-[var(--text)]/75">
                  <span className="font-medium text-[var(--text-strong)]">{t('dh2.card.provides')}: </span>
                  {provides}
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-[var(--text)]/55">{t('dh2.card.lastSync')}</dt>
                    <dd className="text-[var(--text-strong)]">
                      {last ? (
                        <>
                          <span>{lastRel}</span>
                          <span className="block text-[11px] text-[var(--text)]/60 tabular-nums">{lastAbs}</span>
                        </>
                      ) : (
                        t('dh2.card.never')
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text)]/55">{t('dh2.card.nextSync')}</dt>
                    <dd className="text-[var(--text-strong)]">
                      {p.nextAutoSyncAt ? (
                        <>
                          <span>{nextRel}</span>
                          <span className="block text-[11px] text-[var(--text)]/60 tabular-nums">{nextAbs}</span>
                        </>
                      ) : (
                        <span className="text-[var(--text)]/65">{t('dh2.card.noSchedule')}</span>
                      )}
                    </dd>
                  </div>
                </dl>

                <div className="text-xs space-y-1">
                  <p className="text-[var(--text)]/55">{t('dh2.card.result')}</p>
                  <p className={status === 'ERROR' || status === 'PAUSED' ? 'text-[var(--warning)]' : 'text-[var(--text-strong)]'} data-testid={`dh2-msg-${p.providerId}`}>
                    {trText ?? t('dh2.card.noResult')}
                  </p>
                  <p className="text-[11px] text-[var(--text)]/60 tabular-nums">{candles > 0 ? t('dh2.card.candles', { n: candles }) : t('dh2.card.noCandles')}</p>
                </div>

                {rawMsg && (
                  <details className="text-xs">
                    <summary className="min-h-10 inline-flex items-center cursor-pointer text-[var(--accent-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded">
                      {t('dh2.card.detailSummary')}
                    </summary>
                    <p className="mt-1 text-[var(--text)]/65">{t('dh2.card.raw')}:</p>
                    <p className="font-mono text-[11px] text-[var(--text)]/75 break-words">{rawMsg}</p>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <details data-testid="dh2-guide" className="bg-[var(--surface)] border border-[var(--border)] rounded-lg px-4 text-sm">
        <summary className="min-h-10 flex items-center cursor-pointer font-medium text-[var(--text-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded">
          {t('dh2.guide.title')} — {t('dh2.guide.summary')}
        </summary>
        <div className="pb-4 space-y-2 text-xs text-[var(--text)]/80">
          <p>{t('dh2.guide.p1')}</p>
          <p>{t('dh2.guide.p2')}</p>
          <p>{t('dh2.guide.p3')}</p>
          <p className="font-medium text-[var(--text-strong)]">{t('dh2.guide.orderTitle')}</p>
          <ol className="list-decimal pl-5 space-y-1">
            {(['o1', 'o2', 'o3', 'o4', 'o5', 'o6'] as const).map((k) => (
              <li key={k}>{t(`dh2.guide.${k}`)}</li>
            ))}
          </ol>
          <p>{t('dh2.guide.auto')}</p>
          <p className="text-[var(--text)]/60">{t('dh2.guide.file')}</p>
        </div>
      </details>
    </section>
  );
}
