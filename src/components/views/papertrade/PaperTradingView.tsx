import { onTablistKeyDown, tablistRef } from '../../../shared/hooks/tablistKeys';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TrapDialog } from '../../common/TrapDialog';
import { lazyWithRetry } from '../../common/lazyWithRetry';
import { AlertTriangle, GraduationCap, LogIn } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useTerminal } from '../../../contexts/TerminalContext';
import { getFirestoreModules } from '../../../firebase';
import { fmtDateTime, fmtFixed, fmtInt, useT, type TKey } from '../../../i18n';
import {
  DEFAULT_CAPITAL_VND,
  accountSnapshot,
  balanceAfterClose,
  checkOrder,
  checkQuoteTradable,
  computeClose,
  contractValueUsd,
  fillPrice,
  marginPerContractUsd,
  pnlBreakdown,
  runAutoClose,
  unrealisedUsd,
  validateSpec,
  type OrderCheck,
  type PaperSettings,
  type PricedPosition,
  type Side,
  type ValidSpec,
} from './paperMath';
import {
  PAPER_LIMITS,
  closeOps,
  closeSessionOps,
  deleteSessionOps,
  newPaperId,
  newSession,
  openOps,
  resetSessionOps,
  sanitizeSettings,
  validateCapital,
  validateSessionName,
  type PaperPosition,
  type PaperSession,
} from './paperModel';
import { SessionHistory } from './SessionHistory';
import { SessionReport, type NoteOption } from './SessionReport';
import { PaperStatsPanel } from './PaperStatsPanel';
import { JournalCard } from './JournalCard';
import { EventRiskBanner } from './EventRiskBanner';
import { WeeklyReviewCard } from './WeeklyReviewCard';
import { ExpiryCalendar, RollReminderChip } from './ExpiryCalendar';
import { fieldErrorProps, paperBadNumberFields, paperOrderReasonFields, type PaperOrderField, type PaperSessionField } from '../../common/fieldErrors';
import { Stat, bigBtn, cardCls, fmtPct, fmtVnd, inputCls, labelCls, pnlColor, signedVnd } from './paperUi';
import { usePaperStore } from './usePaperStore';
import { RiskSizingCard } from './RiskSizingCard';
import { CoolOffBanner, CoolOffToggle } from './CoolOffBanner';
import { coolOffNow } from './coolOffPrefs';
import { OrderCalculator } from '../learn/OrderCalculator';
import { fetchJsonWithRetry } from '../../../shared/utils/http';
import { PlanBadge, PreTradeChecklist } from './PreTradeChecklist';
const ReplayView = lazyWithRetry(() => import('../replay/ReplayView'), (m) => m.ReplayView, undefined, 'ReplayView');
import { useServerCapabilities } from '../../../hooks/useServerCapabilities';
const ContestView = lazyWithRetry(() => import('../contest/ContestView'), (m) => m.ContestView, undefined, 'ContestView');
import {
  DEFAULT_RISK_LIMIT_PCT,
  EMPTY_ANSWERS,
  buildPlan,
  computeRisk,
  eventsState,
  scoreChecklist,
  warnCount,
  type Answer,
  type Answers,
  type EventState,
  type PaperPlan,
} from './checklist';

interface FxState {
  rate: number | null;
  asOf: string | null;
}

/** Vietcombank posted USD/VND (UNOFFICIAL), refreshed every 5 minutes. */
function useVcbRate(): FxState {
  const [fx, setFx] = useState<FxState>({ rate: null, asOf: null });
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch('/api/macro/fx');
        if (!res.ok) return;
        const json = (await res.json()) as { items?: { id: string; value: number | null; status: string; asOf: string | null }[] };
        const item = json.items?.find((i) => i.id === 'USDVND_VCB');
        if (alive && item && typeof item.value === 'number' && item.value > 0 && item.status !== 'UNAVAILABLE' && item.status !== 'INVALID') {
          setFx({ rate: item.value, asOf: item.asOf });
        }
      } catch {
        /* keep previous */
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 300_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  return fx;
}

/** Research notes of the signed-in owner, for linking a trade journal to a note (cloud mode only). */
function useNoteOptions(enabled: boolean, uid: string | null): NoteOption[] {
  const [notes, setNotes] = useState<NoteOption[]>([]);
  useEffect(() => {
    if (!enabled || !uid) {
      setNotes([]);
      return;
    }
    // Firestore SDK is loaded only for signed-in owners; guests never fetch it.
    let disposed = false;
    let unsub: (() => void) | null = null;
    void getFirestoreModules()
      .then(({ db, collection, onSnapshot, query, where }) => {
        if (disposed) return;
        unsub = onSnapshot(
          query(collection(db, 'researchNotes'), where('userId', '==', uid)),
          (snap) => setNotes(snap.docs.map((d) => ({ id: d.id, title: String(d.data().title ?? d.id), instrumentId: String(d.data().instrumentId ?? '') }))),
          () => setNotes([])
        );
      })
      .catch((err) => {
        console.error('[useNoteOptions] Firestore load failed', err);
        if (!disposed) setNotes([]);
      });
    return () => {
      disposed = true;
      unsub?.();
    };
  }, [enabled, uid]);
  return notes;
}

const numOrNull = (s: string): number | null | 'bad' => {
  const v = s.trim();
  if (v === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 'bad';
};

interface PendingOrder {
  instId: string;
  side: Side;
  contracts: number;
  quote: number;
  fill: number;
  stopLoss: number | null;
  takeProfit: number | null;
  explicitMarginUsd: number | null;
  check: Extract<OrderCheck, { ok: true }>;
  delayed: boolean;
  plan: PaperPlan;
  /** Checklist items not met (+1 if risk over limit); 0 = nothing to warn about. */
  warn: number;
}

/** T58 "Giao dịch thử": paper trading with virtual money in practice sessions. LEARNING ONLY — no broker. */
/**
 * Compact gold "virtual money" badge; the full learning-only disclaimer opens in a popover (pattern copied from
 * InstrumentOverview ContextCard). Shown once here instead of a tab note + banner.
 */
function VirtualMoneyBadge({ label, aria, text }: { label: string; aria: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex" role="note">
      <button
        type="button"
        aria-label={`${label}. ${aria}`}
        aria-expanded={open}
        aria-controls="pt-disclaimer-tip"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        data-testid="pt-virtual-badge"
        className="inline-flex items-center gap-1 min-h-8 px-2.5 py-1 rounded-full border border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[11px] font-medium text-[var(--warning)] whitespace-nowrap hover:bg-[var(--warning)]/20"
      >
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        {label}
      </button>
      {open && (
        <span
          id="pt-disclaimer-tip"
          role="tooltip"
          className="absolute left-0 top-full z-20 mt-1.5 w-[min(20rem,calc(100vw-2rem))] text-xs leading-relaxed text-[var(--text)] bg-[var(--surface-2)] border border-[var(--border)] rounded-lg p-2.5 shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function PaperTradingView() {
  const t = useT();
  const { user, signInWithGoogle } = useAuth();
  const { instruments, quotesBySymbol, refreshQuotes } = useTerminal();
  const store = usePaperStore();
  const { state, dispatch } = store;
  const cloud = store.mode === 'cloud';
  const vcb = useVcbRate();
  const notes = useNoteOptions(cloud, user?.uid ?? null);

  const { persistentStorage } = useServerCapabilities();
  const [tab, setTab] = useState<'trade' | 'stats' | 'history' | 'replay' | 'contest'>('trade');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [importDismissed, setImportDismissed] = useState(false);
  const [manualFx, setManualFx] = useState('');

  // new-session form
  const [newName, setNewName] = useState(() => t('pt.session.defaultName', { date: new Date().toLocaleDateString('vi-VN') }));
  const [newCapital, setNewCapital] = useState(String(DEFAULT_CAPITAL_VND));
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrField, setFormErrField] = useState<PaperSessionField | null>(null);

  // order form
  const [instId, setInstId] = useState('');
  const [side, setSide] = useState<Side>('LONG');
  const [qty, setQty] = useState('1');
  const [slText, setSlText] = useState('');
  const [tpText, setTpText] = useState('');
  const [marginText, setMarginText] = useState('');
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderErrFields, setOrderErrFields] = useState<PaperOrderField[]>([]);
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [answers, setAnswers] = useState<Answers>(EMPTY_ANSWERS);
  const [eventsManual, setEventsManual] = useState<Answer>(null);
  const [limitText, setLimitText] = useState(String(DEFAULT_RISK_LIMIT_PCT));
  const [upcoming, setUpcoming] = useState<{ date: string; kind?: string }[] | null>(null);
  // True only when the server actually fetched official ESMIS WASDE dates; otherwise the banner estimates.
  const [wasdeKnown, setWasdeKnown] = useState(false);

  // position editing + settings draft
  const [editPos, setEditPos] = useState<{ id: string; sl: string; tp: string; journal: string; noteId: string } | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<Record<keyof PaperSettings, string> | null>(null);

  const instById = useMemo(() => new Map(instruments.map((i) => [i.id, i])), [instruments]);
  const instrumentName = useCallback((id: string) => {
    const i = instById.get(id);
    return i ? `${i.productName} (${i.exchangeSymbol})` : id;
  }, [instById]);

  const activeSessions = useMemo(() => state.sessions.filter((s) => s.status === 'active').sort((a, b) => b.createdAtMs - a.createdAtMs), [state.sessions]);
  const session = activeSessions.find((s) => s.id === selectedId) ?? activeSessions[0] ?? null;
  const positions = useMemo(() => (session ? state.positions.filter((p) => p.sessionId === session.id) : []), [state.positions, session]);
  const trades = useMemo(() => (session ? state.trades.filter((x) => x.sessionId === session.id) : []), [state.trades, session]);

  const manual = Number(manualFx.replace(',', '.'));
  const fx: number | null = manual > 0 ? manual : vcb.rate;
  const fxForView = fx ?? positions[0]?.entryFxRate ?? 0;

  const priced = useMemo<PricedPosition[]>(() => {
    const out: PricedPosition[] = [];
    for (const p of positions) {
      const inst = instById.get(p.instrumentId);
      const sp = inst ? validateSpec(inst.specification) : null;
      if (!inst || !sp || !sp.ok) continue;
      const gate = checkQuoteTradable(quotesBySymbol[inst.exchangeSymbol]);
      out.push({ pos: p, spec: sp.spec, price: gate.ok ? gate.price : null });
    }
    return out;
  }, [positions, instById, quotesBySymbol]);

  const snap = useMemo(() => (session ? accountSnapshot(session.balanceVnd, priced, fxForView, session.settings) : null), [session, priced, fxForView]);
  const breakdown = useMemo(
    () =>
      session && snap
        ? pnlBreakdown(session.startingCapitalVnd, snap, positions, trades.map((x) => ({ instrumentId: x.instrumentId, pnlVnd: x.pnlVnd, feesVnd: x.feesVnd, rMultiple: x.rMultiple, closedAtMs: x.closedAtMs })))
        : null,
    [session, snap, positions, trades]
  );

  // Automatic stop-loss / take-profit / forced close, evaluated on every quote refresh.
  const autoBusy = useRef(false);
  useEffect(() => {
    if (!session || !fx || autoBusy.current || priced.length === 0 || !store.ready) return;
    const r = runAutoClose(session.balanceVnd, priced, fx, session.settings);
    if (r.closes.length === 0) return;
    autoBusy.current = true;
    const now = Date.now();
    const specs = r.closes.flatMap((c) => {
      const position = positions.find((p) => p.id === c.positionId);
      return position ? [{ position, exitPrice: c.exitPrice, calc: c.calc, reason: c.reason }] : [];
    });
    void dispatch(closeOps(session, specs, r.balanceVnd, fx, now)).then((err) => {
      autoBusy.current = false;
      setMessage(err ?? t('pt.auto.closed', { n: specs.length }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priced, fx, session?.balanceVnd, session?.id, store.ready]);

  // ----- selected instrument for the order form
  const inst = instById.get(instId) ?? null;
  const specRes = inst ? validateSpec(inst.specification) : null;
  const gate = inst ? checkQuoteTradable(quotesBySymbol[inst.exchangeSymbol]) : null;

  // Auto-check "no major report in 24h": needs the drivers calendar; null (manual item) when unavailable.
  const driverSymbol = inst?.exchangeSymbol ?? null;
  useEffect(() => {
    setUpcoming(null);
    setWasdeKnown(false);
    if (!driverSymbol) return;
    const ctrl = new AbortController();
    fetchJsonWithRetry<{ events?: { status?: string; upcoming?: { date: string; kind?: string }[]; wasdeKnown?: boolean } }>(`/api/drivers/${encodeURIComponent(driverSymbol)}`, { signal: ctrl.signal })
      .then((d) => {
        const ev = d?.events;
        if (!ctrl.signal.aborted && ev && ev.status !== 'UNAVAILABLE' && Array.isArray(ev.upcoming)) {
          setUpcoming(ev.upcoming);
          setWasdeKnown(ev.wasdeKnown === true);
        }
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [driverSymbol]);
  const events: EventState = useMemo(() => eventsState(upcoming, Date.now()), [upcoming]);
  const limitPct = (() => {
    const v = Number(limitText.replace(',', '.'));
    return Number.isFinite(v) && v > 0 && v <= 100 ? v : DEFAULT_RISK_LIMIT_PCT;
  })();
  const score = useMemo(() => scoreChecklist(answers, events, eventsManual), [answers, events, eventsManual]);
  const slNow = numOrNull(slText);
  const tpNow = numOrNull(tpText);
  const riskNow = useMemo(() => {
    if (!session || !snap || !specRes || !specRes.ok || !gate || !gate.ok || !fx) return null;
    const contracts = Number(qty);
    if (slNow === 'bad' || tpNow === 'bad' || !Number.isInteger(contracts)) return null;
    const fill = fillPrice(specRes.spec, side, gate.price, session.settings.slippageTicks, true);
    return computeRisk({ side, fill, stopLoss: slNow, takeProfit: tpNow, contracts, pointValueUsd: specRes.spec.pointValueUsd, feePerContractUsd: session.settings.feePerContractUsd, fx, equityVnd: snap.equityVnd, limitPct });
  }, [session, snap, specRes, gate, fx, qty, side, slNow, tpNow, limitPct]);

  const createSession = async () => {
    const name = validateSessionName(newName);
    setFormErrField(name ? 'name' : null);
    if (name) return setFormError(t(`pt.err.${name}` as TKey));
    const cap = Number(newCapital.replace(/[.,\s]/g, ''));
    if (validateCapital(cap)) setFormErrField('capital');
    if (validateCapital(cap)) return setFormError(t('pt.err.capitalRange', { min: fmtInt(PAPER_LIMITS.capitalMin), max: fmtInt(PAPER_LIMITS.capitalMax) }));
    setFormError(null);
    const s = newSession(newPaperId('ses'), newName, cap);
    const err = await dispatch([{ t: 'sessionCreate', session: s }]);
    if (err) setFormError(err);
    else {
      setSelectedId(s.id);
      setMessage(null);
    }
  };

  const prepareOrder = () => {
    setOrderError(null);
    setOrderErrFields([]);
    if (coolOffNow(state)) return setOrderError(t('co.blocked'));
    if (!session || !snap || !inst) return setOrderError(t('pt.err.pickInstrument'));
    if (!specRes || !specRes.ok) return setOrderError(t(`pt.specBlock.${specRes ? specRes.reason : 'NO_SPEC'}` as TKey));
    if (!gate || !gate.ok) return setOrderError(t(`pt.block.${gate ? gate.reason : 'NO_QUOTE'}` as TKey));
    if (!fx) return setOrderError(t('pt.err.noFx'));
    const contracts = Number(qty);
    const sl = numOrNull(slText);
    const tp = numOrNull(tpText);
    const mg = numOrNull(marginText);
    setOrderErrFields(paperBadNumberFields(sl, tp, mg));
    if (sl === 'bad' || tp === 'bad' || mg === 'bad') return setOrderError(t('pt.err.badNumber'));
    const fill = fillPrice(specRes.spec, side, gate.price, session.settings.slippageTicks, true);
    const check = checkOrder(specRes.spec, { side, contracts, fill, stopLoss: sl, takeProfit: tp, explicitMarginUsd: mg }, snap, fx, session.settings);
    setOrderErrFields(check.ok ? [] : paperOrderReasonFields(check.reason));
    if (!check.ok) return setOrderError(t(`pt.order.${check.reason}` as TKey));
    const risk = computeRisk({ side, fill, stopLoss: sl, takeProfit: tp, contracts, pointValueUsd: specRes.spec.pointValueUsd, feePerContractUsd: session.settings.feePerContractUsd, fx, equityVnd: snap.equityVnd, limitPct });
    const plan = buildPlan(answers, events, eventsManual, risk, limitPct);
    const warn = warnCount(scoreChecklist(answers, events, eventsManual), risk);
    setPending({ instId: inst.id, side, contracts, quote: gate.price, fill, stopLoss: sl, takeProfit: tp, explicitMarginUsd: mg, check, delayed: gate.delayed, plan, warn });
  };

  const confirmOrder = async () => {
    if (!pending || !session || !fx || !specRes || !specRes.ok) return;
    if (coolOffNow(state)) {
      setPending(null);
      return setOrderError(t('co.blocked'));
    }
    const perContract = marginPerContractUsd(specRes.spec, pending.fill, session.settings.marginPct, pending.explicitMarginUsd);
    const position: PaperPosition = {
      id: newPaperId('pos'),
      sessionId: session.id,
      instrumentId: pending.instId,
      side: pending.side,
      contracts: pending.contracts,
      entryPrice: pending.fill,
      stopLoss: pending.stopLoss,
      takeProfit: pending.takeProfit,
      marginPerContractUsd: perContract,
      entryFeeVnd: pending.check.feeVnd,
      entryFxRate: fx,
      journal: '',
      researchNoteId: '',
      openedAtMs: Date.now(),
      plan: pending.plan,
    };
    const err = await dispatch(openOps(session, position));
    setPending(null);
    if (err) setOrderError(err);
    else {
      setMessage(t('pt.order.filled'));
      setSlText('');
      setTpText('');
      setAnswers(EMPTY_ANSWERS);
      setEventsManual(null);
    }
  };

  const closeManually = async (p: PaperPosition) => {
    if (!session) return;
    const pi = priced.find((x) => x.pos.id === p.id);
    const instOfPos = instById.get(p.instrumentId);
    const gateP = instOfPos ? checkQuoteTradable(quotesBySymbol[instOfPos.exchangeSymbol]) : null;
    if (!gateP || !gateP.ok) return setMessage(t(`pt.block.${gateP ? gateP.reason : 'NO_QUOTE'}` as TKey));
    if (!pi) return setMessage(t('pt.block.NO_QUOTE'));
    if (!fx) return setMessage(t('pt.err.noFx'));
    const exit = fillPrice(pi.spec, p.side, gateP.price, session.settings.slippageTicks, false);
    const calc = computeClose(pi.spec, p, exit, fx, session.settings);
    if (!window.confirm(t('pt.close.confirm', { price: fmtFixed(exit, 2), pnl: signedVnd(calc.pnlVnd) }))) return;
    const err = await dispatch(closeOps(session, [{ position: p, exitPrice: exit, calc, reason: 'MANUAL' }], balanceAfterClose(session.balanceVnd, p, calc), fx, Date.now()));
    setMessage(err ?? t('pt.close.done'));
  };

  const savePosition = async () => {
    if (!editPos) return;
    const sl = numOrNull(editPos.sl);
    const tp = numOrNull(editPos.tp);
    if (sl === 'bad' || tp === 'bad') return setMessage(t('pt.err.badNumber'));
    const err = await dispatch([{ t: 'positionUpdate', id: editPos.id, patch: { stopLoss: sl, takeProfit: tp, journal: editPos.journal.slice(0, PAPER_LIMITS.journalMax), researchNoteId: editPos.noteId } }]);
    if (err) setMessage(err);
    else setEditPos(null);
  };

  const saveSettings = async () => {
    if (!session || !settingsDraft) return;
    const num = (k: keyof PaperSettings) => Number(settingsDraft[k].replace(',', '.'));
    const next = sanitizeSettings({ marginPct: num('marginPct'), feePerContractUsd: num('feePerContractUsd'), slippageTicks: num('slippageTicks'), marginCallPct: num('marginCallPct'), stopOutPct: num('stopOutPct') });
    if (next.stopOutPct >= next.marginCallPct) return setMessage(t('pt.err.thresholds'));
    const err = await dispatch([{ t: 'sessionUpdate', id: session.id, patch: { settings: next } }]);
    if (err) setMessage(err);
    else setSettingsDraft(null);
  };

  const resetSession = async () => {
    if (!session || !window.confirm(t('pt.session.resetConfirm'))) return;
    const err = await dispatch(resetSessionOps(state, session.id));
    setMessage(err ?? t('pt.session.resetDone'));
  };

  const closeSession = async () => {
    if (!session) return;
    if (positions.length > 0) return setMessage(t('pt.session.closeNeedsFlat'));
    if (!window.confirm(t('pt.session.closeConfirm', { name: session.name }))) return;
    const err = await dispatch(closeSessionOps(session, Date.now()));
    setMessage(err ?? t('pt.session.closeDone'));
  };

  const deleteSession = async (s: PaperSession) => {
    if (!window.confirm(t('pt.session.deleteConfirm', { name: s.name }))) return;
    const err = await dispatch(deleteSessionOps(state, s.id));
    if (err) setMessage(err);
  };

  const updateTrade = (id: string, patch: { journal?: string; researchNoteId?: string }) => {
    void dispatch([{ t: 'tradeUpdate', id, patch }]).then((err) => err && setMessage(err));
  };

  const mgText = (spec: ValidSpec, price: number, s: PaperSettings) => fmtFixed(marginPerContractUsd(spec, price, s.marginPct, null), 0);

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-xl font-semibold text-[var(--text-strong)] tracking-tight flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
            {t('pt.title')}
          </h2>
          <VirtualMoneyBadge label={t('pt.badge')} aria={t('pt.badgeAria')} text={t('pt.disclaimer')} />
        </div>
        <p className="text-sm text-[var(--text)]/70 mt-1 truncate" title={t('pt.subtitle')}>
          {t('pt.subtitle')}
        </p>
      </div>

      {/* Sign-in / storage mode */}
      {!user ? (
        <div className={`${cardCls} flex flex-wrap items-center gap-3`}>
          <button type="button" data-signin="" onClick={() => void signInWithGoogle()} className={`${bigBtn} bg-[var(--accent)] hover:bg-[var(--accent)]/90 text-white`}>
            <LogIn className="w-4 h-4" aria-hidden="true" />
            {t('pt.auth.signIn')}
          </button>
          <p className="text-xs text-[var(--text)]/70 flex-1 min-w-[14rem]">{t('pt.auth.localNote')}</p>
        </div>
      ) : !user.emailVerified ? (
        <div className={`${cardCls} text-xs text-[var(--warning)]`}>{t('pt.auth.verify')}</div>
      ) : (
        <p className="text-[11px] text-[var(--positive)]">{t('pt.auth.cloud')}</p>
      )}

      {cloud && store.localPending.sessions.length > 0 && !importDismissed && (
        <div className={`${cardCls} space-y-2 border-[var(--accent)]/50`}>
          <p className="text-sm text-[var(--text-strong)]">{t('pt.import.title', { n: store.localPending.sessions.length })}</p>
          <p className="text-xs text-[var(--text)]/70">{t('pt.import.body')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${bigBtn} bg-[var(--accent)] text-white`}
              onClick={() => void store.importLocal().then((err) => setMessage(err ?? t('pt.import.done')))}
            >
              {t('pt.import.yes')}
            </button>
            <button type="button" className={`${bigBtn} border border-[var(--border)]`} onClick={() => setImportDismissed(true)}>{t('pt.import.later')}</button>
            <button type="button" className={`${bigBtn} border border-[var(--border)] text-[var(--negative)]`} onClick={() => window.confirm(t('pt.import.discardConfirm')) && store.discardLocal()}>{t('pt.import.discard')}</button>
          </div>
        </div>
      )}

      {store.error && <p className="text-xs text-[var(--negative)]" role="alert">{store.error}</p>}
      {message && <p className="text-xs text-[var(--accent-text)]" role="status">{message}</p>}

      <div className="flex gap-2 overflow-x-auto snap-x -mx-1 px-1 pb-1" role="tablist" ref={tablistRef} onKeyDown={onTablistKeyDown}>
        {(['trade', 'stats', 'history', 'replay', 'contest'] as const).filter((k) => k !== 'contest' || persistentStorage).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`shrink-0 snap-start whitespace-nowrap min-h-10 px-4 py-2 text-sm rounded-md border ${tab === k ? 'bg-[var(--accent)] border-[var(--accent)] text-white' : 'border-[var(--border)] text-[var(--text)]/80'}`}
          >
            {t(k === 'trade' ? 'pt.tab.trade' : k === 'stats' ? 'ps.tab' : k === 'replay' ? 'rp.tab' : k === 'contest' ? 'ct.tab' : 'pt.tab.history')}
          </button>
        ))}
      </div>

      {tab === 'contest' && persistentStorage ? (
        <ContestView />
      ) : tab === 'replay' ? (
        <ReplayView />
      ) : !store.ready ? (
        <p className="text-sm text-[var(--text)]/60">{t('pt.loading')}</p>
      ) : tab === 'stats' ? (
        <div className="space-y-5">
          <WeeklyReviewCard trades={trades} startingCapitalVnd={session?.startingCapitalVnd ?? 0} instrumentName={instrumentName} />
          <JournalCard trades={trades} instrumentName={instrumentName} />
          <PaperStatsPanel startingCapitalVnd={session?.startingCapitalVnd ?? 0} trades={trades} instrumentName={instrumentName} />
        </div>
      ) : tab === 'history' ? (
        <SessionHistory
          state={state}
          notes={notes}
          instrumentName={instrumentName}
          onUpdateTrade={updateTrade}
          onDeleteSession={(s) => void deleteSession(s)}
          onRenameSession={(s, name) => void dispatch([{ t: 'sessionUpdate', id: s.id, patch: { name } }]).then((err) => err && setMessage(err))}
        />
      ) : (
        <div className="space-y-5">
          {/* Session picker / creator */}
          <div className={`${cardCls} space-y-3`}>
            <h2 className="text-sm font-semibold text-[var(--text-strong)]">{t('pt.session.title')}</h2>
            {activeSessions.length > 0 && (
              <div>
                <label htmlFor="pt-session" className={labelCls}>{t('pt.session.pick')}</label>
                <select id="pt-session" value={session?.id ?? ''} onChange={(e) => setSelectedId(e.target.value)} className={inputCls}>
                  {activeSessions.map((s) => <option key={s.id} value={s.id}>{s.name} · {fmtDateTime(s.createdAtMs)}</option>)}
                </select>
              </div>
            )}
            <form
              className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end"
              onSubmit={(e) => {
                e.preventDefault();
                void createSession();
              }}
            >
              <div>
                <label htmlFor="pt-name" className={labelCls}>{t('pt.session.name')}</label>
                <input id="pt-name" {...fieldErrorProps(!!formError && formErrField === 'name', 'pt-form-err')} value={newName} maxLength={PAPER_LIMITS.nameMax} onChange={(e) => setNewName(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor="pt-capital" className={labelCls}>{t('pt.session.capital')}</label>
                <input id="pt-capital" {...fieldErrorProps(!!formError && formErrField === 'capital', 'pt-form-err')} inputMode="numeric" value={newCapital} onChange={(e) => setNewCapital(e.target.value)} className={`${inputCls} font-mono`} />
              </div>
              <button type="submit" className={`${bigBtn} bg-[var(--positive)] hover:bg-[var(--positive)]/90 text-[var(--on-positive)]`}>{t('pt.session.create')}</button>
            </form>
            {formError && <p id="pt-form-err" className="text-xs text-[var(--negative)]" role="alert">{formError}</p>}
          </div>

          {session && snap && (
            <>
              {/* Account */}
              <div className={`${cardCls} space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--text-strong)]">{session.name}</h2>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="px-3 py-2 border border-[var(--border)] text-xs rounded-md" onClick={() => void resetSession()}>{t('pt.session.reset')}</button>
                    <button type="button" className="px-3 py-2 border border-[var(--border)] text-xs rounded-md" onClick={() => void closeSession()}>{t('pt.session.close')}</button>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <Stat label={t('pt.acc.start')} value={fmtVnd(session.startingCapitalVnd)} />
                  <Stat label={t('pt.acc.balance')} value={fmtVnd(session.balanceVnd)} hint={t('pt.acc.balanceHint')} />
                  <Stat label={t('pt.acc.equity')} value={fmtVnd(snap.equityVnd)} hint={t('pt.acc.equityHint')} />
                  <Stat label={t('pt.acc.unrealised')} value={signedVnd(snap.unrealisedVnd)} tone={pnlColor(snap.unrealisedVnd)} />
                  <Stat label={t('pt.acc.margin')} value={fmtVnd(snap.usedMarginVnd)} hint={t('pt.acc.marginHint')} />
                  <Stat label={t('pt.acc.free')} value={fmtVnd(snap.freeMarginVnd)} hint={t('pt.acc.freeHint')} />
                  <Stat label={t('pt.acc.level')} value={snap.marginLevelPct === null ? '—' : fmtPct(snap.marginLevelPct, 0)} hint={t('pt.acc.levelHint')} />
                  <Stat label={t('pt.acc.fx')} value={fx ? `${fmtInt(fx)} đ` : '—'} hint={t('pt.acc.fxHint')} />
                </div>
                {snap.status === 'MARGIN_CALL' && (
                  <p role="alert" className="text-xs text-[var(--warning)] bg-[var(--warning)]/10 border border-[var(--warning)]/40 rounded-md p-2">{t('pt.warn.marginCall', { pct: session.settings.marginCallPct, stop: session.settings.stopOutPct })}</p>
                )}
                {snap.status === 'STOP_OUT' && (
                  <p role="alert" className="text-xs text-[var(--negative)] bg-[var(--negative)]/10 border border-[var(--negative)]/40 rounded-md p-2">{t('pt.warn.stopOut', { stop: session.settings.stopOutPct })}</p>
                )}
                <div className="text-[11px] text-[var(--text)]/55 flex flex-wrap items-center gap-2">
                  <span>{t('pt.fx.source')}{vcb.asOf ? ` (${vcb.asOf.slice(0, 16).replace('T', ' ')})` : ''}</span>
                  <label htmlFor="pt-fx" className="sr-only">{t('pt.fx.manual')}</label>
                  <input id="pt-fx" inputMode="decimal" placeholder={t('pt.fx.manual')} value={manualFx} onChange={(e) => setManualFx(e.target.value)} className="w-40 bg-[var(--bg)] border border-[var(--border)] rounded-md px-2 py-1 text-xs text-[var(--text-strong)]" />
                </div>
                <details className="text-xs" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !settingsDraft && setSettingsDraft({ marginPct: String(session.settings.marginPct), feePerContractUsd: String(session.settings.feePerContractUsd), slippageTicks: String(session.settings.slippageTicks), marginCallPct: String(session.settings.marginCallPct), stopOutPct: String(session.settings.stopOutPct) })}>
                  <summary className="cursor-pointer text-[var(--accent-text)]">{t('pt.settings.title')}</summary>
                  <div className="mt-3"><CoolOffToggle /></div>
                  {settingsDraft && (
                    <div className="mt-3 space-y-2">
                      <p className="text-[var(--text)]/60">{t('pt.settings.note')}</p>
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                        {(['marginPct', 'feePerContractUsd', 'slippageTicks', 'marginCallPct', 'stopOutPct'] as const).map((k) => (
                          <div key={k}>
                            <label htmlFor={`pt-set-${k}`} className={labelCls}>{t(`pt.settings.${k}` as TKey)}</label>
                            <input id={`pt-set-${k}`} inputMode="decimal" value={settingsDraft[k]} onChange={(e) => setSettingsDraft({ ...settingsDraft, [k]: e.target.value })} className={`${inputCls} font-mono`} />
                          </div>
                        ))}
                      </div>
                      <p className="text-[var(--text)]/60">{t('pt.settings.stopOutExplain')}</p>
                      <button type="button" className="px-4 py-2 bg-[var(--accent)] text-white rounded-md" onClick={() => void saveSettings()}>{t('pt.save')}</button>
                    </div>
                  )}
                </details>
              </div>

              {/* Order ticket */}
              <div className={`${cardCls} space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--text-strong)]">{t('pt.order.title')}</h2>
                  <button type="button" onClick={() => setCalcOpen(true)} className="text-xs text-[var(--accent-text)] underline">{t('oc.open')}</button>
                </div>
                <CoolOffBanner state={state} />
                <div>
                  <label htmlFor="pt-inst" className={labelCls}>{t('pt.order.instrument')}</label>
                  <select id="pt-inst" value={instId} onChange={(e) => { setInstId(e.target.value); setOrderError(null); }} className={inputCls}>
                    <option value="">{t('pt.order.pick')}</option>
                    {instruments.filter((i) => i.enabled).map((i) => <option key={i.id} value={i.id}>{i.productName} · {i.exchangeSymbol}</option>)}
                  </select>
                </div>
                {inst && specRes && gate && (
                  <div className="text-xs space-y-1">
                    {!specRes.ok ? (
                      <p className="text-[var(--negative)]">{t(`pt.specBlock.${specRes.reason}` as TKey)}</p>
                    ) : gate.ok ? (
                      <>
                        <p className="text-[var(--text-strong)]">
                          {t('pt.order.lastPrice')}: <span className="font-mono">{fmtFixed(gate.price, 2)}</span> {inst.specification.quotationUnit}
                          {gate.delayed && <span className="ml-2 text-[var(--warning)]">{t('pt.order.delayed', { min: gate.delayMinutes })}</span>}
                        </p>
                        <p className="text-[var(--text)]/65">
                          {t('pt.order.contractValue')}: {fmtFixed(contractValueUsd(specRes.spec, gate.price), 0)} USD{fx ? ` ≈ ${fmtVnd(contractValueUsd(specRes.spec, gate.price) * fx)}` : ''}
                          {' · '}{t('pt.order.defaultMargin', { usd: mgText(specRes.spec, gate.price, session.settings) })}
                        </p>
                      </>
                    ) : (
                      <p className="text-[var(--negative)]" role="alert">{t(`pt.block.${gate.reason}` as TKey)}</p>
                    )}
                    <button type="button" className="text-[var(--accent-text)] underline" onClick={() => void refreshQuotes()}>{t('pt.order.refresh')}</button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" aria-pressed={side === 'LONG'} onClick={() => setSide('LONG')} className={`${bigBtn} border ${side === 'LONG' ? 'bg-[var(--positive)] border-[var(--positive)] text-[var(--on-positive)]' : 'border-[var(--border)] text-[var(--text)]'}`}>{t('pt.side.buy')}</button>
                  <button type="button" aria-pressed={side === 'SHORT'} onClick={() => setSide('SHORT')} className={`${bigBtn} border ${side === 'SHORT' ? 'bg-[var(--negative)] border-[var(--negative)] text-white' : 'border-[var(--border)] text-[var(--text)]'}`}>{t('pt.side.sell')}</button>
                </div>
                <p className="text-[11px] text-[var(--text)]/60">{side === 'LONG' ? t('pt.side.buyExplain') : t('pt.side.sellExplain')}</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="pt-qty" className={labelCls}>{t('pt.order.qty')}</label>
                    <input id="pt-qty" {...fieldErrorProps(!!orderError && orderErrFields.includes('qty'), 'pt-order-err')} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} className={`${inputCls} font-mono`} />
                  </div>
                  <div>
                    <label htmlFor="pt-sl" className={labelCls}>{t('pt.order.sl')}</label>
                    <input id="pt-sl" {...fieldErrorProps(!!orderError && orderErrFields.includes('sl'), 'pt-order-err')} inputMode="decimal" value={slText} onChange={(e) => setSlText(e.target.value)} className={`${inputCls} font-mono`} placeholder={t('pt.order.optional')} />
                  </div>
                  <div>
                    <label htmlFor="pt-tp" className={labelCls}>{t('pt.order.tp')}</label>
                    <input id="pt-tp" {...fieldErrorProps(!!orderError && orderErrFields.includes('tp'), 'pt-order-err')} inputMode="decimal" value={tpText} onChange={(e) => setTpText(e.target.value)} className={`${inputCls} font-mono`} placeholder={t('pt.order.optional')} />
                  </div>
                  <div>
                    <label htmlFor="pt-margin" className={labelCls}>{t('pt.order.margin')}</label>
                    <input id="pt-margin" {...fieldErrorProps(!!orderError && orderErrFields.includes('margin'), 'pt-order-err')} inputMode="decimal" value={marginText} onChange={(e) => setMarginText(e.target.value)} className={`${inputCls} font-mono`} placeholder={t('pt.order.marginDefault', { pct: session.settings.marginPct })} />
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text)]/60">{t('pt.order.marginAssumed')}</p>
                {specRes?.ok && gate?.ok && snap && (
                  <RiskSizingCard
                    spec={specRes.spec}
                    side={side}
                    entry={fillPrice(specRes.spec, side, gate.price, session.settings.slippageTicks, true)}
                    stop={typeof slNow === 'number' ? slNow : null}
                    equityVnd={snap.equityVnd}
                    fx={fx}
                    onUse={(n) => setQty(String(n))}
                  />
                )}
                <EventRiskBanner symbol={inst?.exchangeSymbol} upcoming={wasdeKnown ? upcoming : null} />
                <PreTradeChecklist
                  answers={answers}
                  onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))}
                  events={events}
                  eventsManual={eventsManual}
                  onEventsManual={setEventsManual}
                  limitText={limitText}
                  limitPct={limitPct}
                  onLimitText={setLimitText}
                  score={score}
                  risk={riskNow}
                />
                <button type="button" onClick={prepareOrder} className={`${bigBtn} w-full bg-[var(--accent)] hover:bg-[var(--accent)]/90 text-white`}>{t('pt.order.review')}</button>
                {orderError && <p id="pt-order-err" className="text-xs text-[var(--negative)]" role="alert">{orderError}</p>}
              </div>

              <ExpiryCalendar instruments={instruments} heldIds={positions.map((x) => x.instrumentId)} />

              {/* Open positions */}
              <div className={cardCls}>
                <h2 className="text-sm font-semibold text-[var(--text-strong)] mb-2">{t('pt.pos.title')}</h2>
                {positions.length === 0 ? (
                  <p className="text-xs text-[var(--text)]/60">{t('pt.pos.none')}</p>
                ) : (
                  <ul className="space-y-3">
                    {positions.map((p) => {
                      const pi = priced.find((x) => x.pos.id === p.id);
                      const upl = pi ? unrealisedUsd(pi) : null;
                      const editing = editPos?.id === p.id;
                      const instNotes = notes.filter((n) => n.instrumentId === p.instrumentId || n.id === p.researchNoteId);
                      return (
                        <li key={p.id} className="border border-[var(--border)] rounded-md p-3 text-xs space-y-2">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span className="text-[var(--text-strong)] font-semibold">{instrumentName(p.instrumentId)}</span>
                            <span className={p.side === 'LONG' ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}>{p.side === 'LONG' ? t('pt.side.long') : t('pt.side.short')} × {p.contracts}</span>
                            <span className="font-mono">{t('pt.pos.entry')} {fmtFixed(p.entryPrice, 2)}</span>
                            <span className="font-mono">{t('pt.pos.now')} {pi?.price != null ? fmtFixed(pi.price, 2) : t('pt.pos.noPrice')}</span>
                            <PlanBadge plan={p.plan} />
                          </div>
                          <RollReminderChip inst={instById.get(p.instrumentId)} />
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            <span className={`font-mono font-semibold ${upl === null ? '' : pnlColor(upl)}`}>
                              {upl === null ? t('pt.pos.noPnl') : `${upl >= 0 ? '+' : ''}${fmtFixed(upl, 2)} USD ≈ ${signedVnd(upl * fxForView)}`}
                            </span>
                            <span className="text-[var(--text)]/70">{t('pt.pos.margin')}: {fmtVnd(p.marginPerContractUsd * p.contracts * fxForView)}</span>
                            <span className="text-[var(--text)]/70">SL {p.stopLoss ?? '—'} · TP {p.takeProfit ?? '—'}</span>
                          </div>
                          {editing ? (
                            <div className="space-y-2">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className={labelCls} htmlFor={`pt-esl-${p.id}`}>{t('pt.order.sl')}</label>
                                  <input id={`pt-esl-${p.id}`} className={`${inputCls} font-mono`} inputMode="decimal" value={editPos.sl} onChange={(e) => setEditPos({ ...editPos, sl: e.target.value })} />
                                </div>
                                <div>
                                  <label className={labelCls} htmlFor={`pt-etp-${p.id}`}>{t('pt.order.tp')}</label>
                                  <input id={`pt-etp-${p.id}`} className={`${inputCls} font-mono`} inputMode="decimal" value={editPos.tp} onChange={(e) => setEditPos({ ...editPos, tp: e.target.value })} />
                                </div>
                              </div>
                              <textarea className={`${inputCls} h-16`} maxLength={PAPER_LIMITS.journalMax} value={editPos.journal} placeholder={t('pt.journal.placeholder')} aria-label={t('pt.journal.title')} onChange={(e) => setEditPos({ ...editPos, journal: e.target.value })} />
                              {instNotes.length > 0 && (
                                <select className={inputCls} value={editPos.noteId} aria-label={t('pt.journal.link')} onChange={(e) => setEditPos({ ...editPos, noteId: e.target.value })}>
                                  <option value="">{t('pt.journal.noLink')}</option>
                                  {instNotes.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
                                </select>
                              )}
                              <div className="flex gap-2">
                                <button type="button" className="px-3 py-2 bg-[var(--accent)] text-white rounded-md" onClick={() => void savePosition()}>{t('pt.save')}</button>
                                <button type="button" className="px-3 py-2 border border-[var(--border)] rounded-md" onClick={() => setEditPos(null)}>{t('pt.cancel')}</button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {p.journal && <p className="text-[var(--text)]/75 whitespace-pre-wrap">{p.journal}</p>}
                              <div className="flex flex-wrap gap-2">
                                <button type="button" className={`${bigBtn} !py-2 bg-[var(--negative)] text-white`} onClick={() => void closeManually(p)}>{t('pt.pos.close')}</button>
                                <button type="button" className="px-3 py-2 border border-[var(--border)] rounded-md" onClick={() => setEditPos({ id: p.id, sl: p.stopLoss === null ? '' : String(p.stopLoss), tp: p.takeProfit === null ? '' : String(p.takeProfit), journal: p.journal, noteId: p.researchNoteId })}>{t('pt.pos.edit')}</button>
                              </div>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <SessionReport
                startingCapitalVnd={session.startingCapitalVnd}
                trades={trades}
                breakdown={breakdown}
                notes={notes}
                instrumentName={instrumentName}
                onUpdateTrade={updateTrade}
              />
            </>
          )}
        </div>
      )}

      {calcOpen && (
        <TrapDialog className="fixed inset-0 z-50 bg-black/70 flex items-start sm:items-center justify-center p-3 overflow-y-auto" label={t('oc.title')} onClose={() => setCalcOpen(false)}>
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-4 sm:p-5 w-full max-w-2xl space-y-3 my-auto">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--text-strong)]">{t('oc.title')}</h2>
              <button type="button" onClick={() => setCalcOpen(false)} className="text-sm text-[var(--accent-text)] underline">{t('oc.close')}</button>
            </div>
            <OrderCalculator instruments={instruments.filter((i) => i.enabled)} initialInstrumentId={inst?.id} initialEntry={gate && gate.ok ? gate.price : null} />
          </div>
        </TrapDialog>
      )}

      {/* Confirm dialog: shows the money at risk before any order is placed. */}
      {pending && session && (
        <TrapDialog className="fixed inset-0 z-50 bg-black/70 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto" label={t('pt.confirm.title')} onClose={() => setPending(null)}>
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5 w-full max-w-md space-y-3 my-auto">
            <h2 className="text-base font-semibold text-[var(--text-strong)]">{t('pt.confirm.title')}</h2>
            <p className="text-sm text-[var(--text-strong)]">
              <span className={pending.side === 'LONG' ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}>{pending.side === 'LONG' ? t('pt.side.buy') : t('pt.side.sell')}</span>
              {' '}{pending.contracts} × {instrumentName(pending.instId)}
            </p>
            <dl className="text-xs grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
              <dt className="text-[var(--text)]/60">{t('pt.confirm.fill')}</dt>
              <dd className="font-mono text-right">{fmtFixed(pending.fill, 2)} <span className="text-[var(--text)]/50">({t('pt.confirm.quote')} {fmtFixed(pending.quote, 2)})</span></dd>
              <dt className="text-[var(--text)]/60">{t('pt.order.contractValue')}</dt>
              <dd className="font-mono text-right">{fmtVnd(pending.check.contractValueVnd)}</dd>
              <dt className="text-[var(--text)]/60">{t('pt.confirm.margin')}</dt>
              <dd className="font-mono text-right">{fmtVnd(pending.check.marginVnd)}</dd>
              <dt className="text-[var(--text)]/60">{t('pt.confirm.fee')}</dt>
              <dd className="font-mono text-right">{fmtVnd(pending.check.feeVnd)}</dd>
              <dt className="text-[var(--text)]/60">SL / TP</dt>
              <dd className="font-mono text-right">{pending.stopLoss ?? '—'} / {pending.takeProfit ?? '—'}</dd>
            </dl>
            <p className="text-sm font-semibold text-[var(--negative)]">
              {pending.check.riskVnd === null ? t('pt.confirm.riskNoStop', { margin: fmtVnd(pending.check.marginVnd) }) : t('pt.confirm.risk', { risk: fmtVnd(pending.check.riskVnd) })}
            </p>
            <p className="text-[11px] text-[var(--text)]/60">{t('pt.confirm.assumptions', { slip: session.settings.slippageTicks, fee: session.settings.feePerContractUsd })}</p>
            {pending.delayed && <p className="text-[11px] text-[var(--warning)]">{t('pt.order.delayed', { min: 15 })}</p>}
            {pending.warn > 0 && (
              <div role="alert" className="border border-[var(--warning)]/50 bg-[var(--warning)]/10 rounded-md p-2 text-xs text-[var(--warning)] space-y-1">
                <p className="font-semibold">{t('ck.warn.body', { n: pending.warn })}</p>
                <p>{t('ck.warn.items', { n: scoreChecklist(pending.plan.answers, pending.plan.eventsOk === null ? null : pending.plan.eventsOk ? 'clear' : 'event').notMet, over: pending.plan.riskPct !== null && pending.plan.riskPct > pending.plan.limitPct ? t('ck.warn.overYes') : t('ck.warn.overNo') })}</p>
              </div>
            )}
            <p className="text-[11px] text-[var(--warning)]">{t('pt.confirm.virtual')}</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className={`${bigBtn} border border-[var(--border)]`} onClick={() => setPending(null)}>{pending.warn > 0 ? t('ck.warn.back') : t('pt.cancel')}</button>
              <button type="button" className={`${bigBtn} bg-[var(--positive)] text-[var(--on-positive)]`} onClick={() => void confirmOrder()}>{pending.warn > 0 ? t('ck.warn.go') : t('pt.confirm.ok')}</button>
            </div>
          </div>
        </TrapDialog>
      )}
    </div>
  );
}
