import { useEffect, useState, type ReactElement } from 'react';
import { CloudOff, X } from 'lucide-react';
import { useT } from '../../i18n';
import { useTerminal } from '../../contexts/TerminalContext';

const DISMISS_PREFIX = 'ctap.backendBanner.dismissed.';

function readDismissed(state: string): boolean {
  try {
    return sessionStorage.getItem(DISMISS_PREFIX + state) === '1';
  } catch {
    return false;
  }
}

/** Persistent notice when the data server is missing (static deploy) or down. Dismissible for the session. */
export function BackendBanner(): ReactElement | null {
  const t = useT();
  const { backendState, recheckBackend } = useTerminal();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (backendState === 'ok') setDismissedKey(null);
  }, [backendState]);

  if (backendState === 'ok' || backendState === 'unknown') return null;
  if (dismissedKey === backendState || readDismissed(backendState)) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_PREFIX + backendState, '1');
    } catch {
      /* storage unavailable */
    }
    setDismissedKey(backendState);
  };
  const retry = async () => {
    setBusy(true);
    try {
      await recheckBackend();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="backend-banner"
      data-backend-state={backendState}
      className="mx-4 mt-3 sm:mx-6 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--warning)]/40 bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
    >
      <CloudOff className="h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words">
        {backendState === 'static-deploy' ? t('err2.banner.static') : t('err2.banner.unreachable')}
      </span>
      <button
        type="button"
        onClick={() => void retry()}
        disabled={busy}
        className="inline-flex min-h-10 items-center rounded-md border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-2)] disabled:opacity-50"
      >
        {t('err2.banner.retry')}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('err2.banner.dismiss')}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-[var(--muted)] hover:text-[var(--text-strong)]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
