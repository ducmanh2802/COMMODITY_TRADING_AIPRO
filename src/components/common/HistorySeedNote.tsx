import { Info } from 'lucide-react';
import { useT } from '../../i18n';
import { useHistorySeed } from '../../hooks/useHistorySeed';

/** Honest note shown in an empty history state while the server seeds daily history after a cold start. */
export function HistorySeedNote({ symbol }: { symbol?: string }) {
  const { seeding, pending } = useHistorySeed();
  const t = useT();
  if (!seeding) return null;
  // If the symbol is known and the pending list is populated, only show for symbols still pending.
  if (symbol && pending.length > 0 && !pending.some((p) => p === symbol || p.endsWith(`:${symbol}`))) return null;
  return (
    <p
      role="status"
      data-testid="history-seed-note"
      className="flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]"
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
      <span>{t('seed.note')}</span>
    </p>
  );
}
