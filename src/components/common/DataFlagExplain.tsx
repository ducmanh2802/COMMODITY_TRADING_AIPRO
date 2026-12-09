import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { explainDataFlags, type FlagInput, type FlagExplainItem } from '../../shared/utils/dataFlagExplain';

const tr = (t: unknown) => t as (k: string, p?: Record<string, string | number>) => string;

/** Plain-language list of explanations (title + one sentence each). Shared by the popover and the "Xem giải thích" lines. */
export function DataFlagList({ items, testId }: { items: FlagExplainItem[]; testId?: string }) {
  const t = tr(useT());
  return (
    <ul className="space-y-2" data-testid={testId}>
      {items.map((it) => (
        <li key={`${it.group}.${it.id}`} data-flag={it.id}>
          <p className="text-xs font-semibold text-[var(--text-strong)]">{t(it.titleKey)}</p>
          <p className="text-xs leading-relaxed text-[var(--text)]">{t(it.bodyKey, it.params)}</p>
        </li>
      ))}
    </ul>
  );
}

/** Short block for inside an existing <details> "Xem giải thích": every flag of this quote explained. */
export function DataFlagLines({ flags, testId = 'data-flag-lines' }: { flags: FlagInput; testId?: string }) {
  const t = tr(useT());
  const items = explainDataFlags(flags);
  return (
    <div className="space-y-1.5" data-testid={testId}>
      <p className="text-xs font-semibold text-[var(--text-strong)]">{t('dfx.section')}</p>
      <DataFlagList items={items} />
    </div>
  );
}

/** Collapsed "Xem giải thích" legend of the common labels, for tables where many badges appear. */
export function DataFlagLegend({ testId = 'data-flag-legend' }: { testId?: string }) {
  const t = tr(useT());
  const items = explainDataFlags({ status: 'CURRENT' })
    .concat(['DELAYED', 'HISTORICAL', 'STALE', 'UNAVAILABLE'].flatMap((status) => explainDataFlags({ status }).slice(0, 1)))
    .concat(explainDataFlags({ status: 'HISTORICAL', kind: 'BENCHMARK', sourceQuality: 'UNOFFICIAL', consistencyFlag: 'ROLL_MISMATCH' }).slice(1));
  return (
    <details className="text-xs text-[var(--text)]/75" data-testid={testId}>
      <summary className="cursor-pointer select-none min-h-10 inline-flex items-center text-[var(--accent-text)]">{t('dfx.details')}: {t('dfx.section')}</summary>
      <div className="mt-1 max-w-2xl">
        <DataFlagList items={items} />
      </div>
    </details>
  );
}

const POP_W = 288;

/**
 * Wraps a badge: tap / Enter / Space opens a popover explaining every flag; Escape, outside click or the
 * close button dismisses it and returns focus. The trigger is a span (role=button) so it can sit inside rows
 * and buttons without invalid nesting. Position is `fixed` and clamped to the viewport (no clipping, no overflow).
 */
export function FlagPopoverTrigger({ flags, label, className, children }: { flags: FlagInput; label: string; className: string; children: ReactNode }) {
  const t = tr(useT());
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; w: number } | null>(null);
  const trigRef = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const place = useCallback(() => {
    const el = trigRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(POP_W, vw - 16);
    const left = Math.max(8, Math.min(r.left, vw - w - 8));
    const popH = popRef.current?.offsetHeight ?? 200;
    const below = r.bottom + 6;
    const top = below + popH > vh - 8 && r.top - popH - 6 > 8 ? r.top - popH - 6 : Math.max(8, Math.min(below, vh - popH - 8));
    setPos({ left, top, w });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    trigRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    const onDown = (e: MouseEvent | TouchEvent) => {
      const n = e.target as Node;
      if (popRef.current?.contains(n) || trigRef.current?.contains(n)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place, close]);

  const items = explainDataFlags(flags);
  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setOpen((v) => !v);
    }
  };

  return (
    <span className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      <span
        ref={trigRef}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={t('dfx.open', { label })}
        data-testid="data-flag-trigger"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onKeyDown}
        className={`${className} cursor-pointer underline decoration-dotted underline-offset-2 max-lg:min-h-10 max-lg:min-w-10 max-lg:justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]`}
      >
        {children}
      </span>
      {open && (
        <div
          ref={popRef}
          id={id}
          role="dialog"
          aria-label={t('dfx.title')}
          data-testid="data-flag-popover"
          style={{ position: 'fixed', left: pos?.left ?? 8, top: pos?.top ?? 8, width: pos?.w ?? POP_W, visibility: pos ? 'visible' : 'hidden' }}
          className="z-50 max-h-[70vh] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-left font-normal whitespace-normal shadow-lg"
        >
          <p className="mb-2 text-xs font-semibold text-[var(--accent-text)]">{t('dfx.title')}</p>
          <DataFlagList items={items} />
          <button
            type="button"
            onClick={close}
            className="mt-2 inline-flex min-h-10 items-center rounded-md border border-[var(--border)] px-3 text-xs text-[var(--text)] hover:bg-[var(--surface)]"
          >
            {t('dfx.close')}
          </button>
        </div>
      )}
    </span>
  );
}
