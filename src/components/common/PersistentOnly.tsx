import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useT } from '../../i18n';
import { useServerCapabilities } from '../../hooks/useServerCapabilities';

/** Renders children only when the server can store data durably; otherwise a short honest note (web build). */
export function PersistentOnly({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  const { persistentStorage } = useServerCapabilities();
  const t = useT();
  if (persistentStorage) return <>{children}</>;
  return (
    <p
      role="note"
      data-testid="persist-only-note"
      className={`flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--muted)] ${compact ? 'px-3 py-2' : 'p-4'}`}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
      <span>{t('web.persistOnly')}</span>
    </p>
  );
}
