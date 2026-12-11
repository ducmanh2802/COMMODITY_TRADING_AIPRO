/**
 * CBOT grain/oilseed trading hours (ZC ZS ZW ZM ZL ZR), pure functions, no I/O.
 * Globex hours in America/Chicago: Sun 19:00 -> Fri 13:20 CT; daily break 07:45-08:30 CT;
 * Mon-Thu closed 13:20-19:00 CT. Early-close days (cbotEarlyCloses.ts) end earlier. Days in the CME_US holiday calendar are treated as closed.
 * Used to measure quote age in OPEN minutes only, so breaks, nights, weekends and holidays
 * never make a still-valid last price look STALE.
 */
import { earlyCloseMinute } from './cbotEarlyCloses.ts';
import { resolveHolidays } from '../../src/shared/contracts/holidays/index.ts';

export type CbotSessionState = 'OPEN' | 'BREAK' | 'CLOSED';

const MIN = 60_000;
const CHICAGO = 'America/Chicago';

const offsetFmt = new Intl.DateTimeFormat('en-US', { timeZone: CHICAGO, timeZoneName: 'shortOffset' });

/** Chicago UTC offset in ms at an instant (CST -6h, CDT -5h). */
function chicagoOffsetMs(ms: number): number {
  const part = offsetFmt.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-6';
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(part);
  if (!m) return -6 * 60 * MIN;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0)) * MIN;
}

const holidayCache = new Map<number, ReadonlySet<string>>();
function cmeHolidays(year: number): ReadonlySet<string> {
  let s = holidayCache.get(year);
  if (!s) {
    s = new Set(resolveHolidays(['CME_US'], year, year).dates);
    holidayCache.set(year, s);
  }
  return s;
}

function stateAtLocal(localMs: number): CbotSessionState {
  const d = new Date(localMs); // "local wall clock" encoded as UTC fields
  const dow = d.getUTCDay();
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (dow === 6) return 'CLOSED';
  // The evening session (from 19:00 CT) belongs to the NEXT trade date: a holiday closes it too.
  const tradeDay = new Date(localMs + (min >= 19 * 60 ? 24 * 60 * MIN : 0));
  if (cmeHolidays(tradeDay.getUTCFullYear()).has(tradeDay.toISOString().slice(0, 10))) return 'CLOSED';
  if (dow === 0) return min >= 19 * 60 ? 'OPEN' : 'CLOSED';
  if (min >= 7 * 60 + 45 && min < 8 * 60 + 30) return 'BREAK';
  const closeMin = earlyCloseMinute(d.toISOString().slice(0, 10)) ?? 13 * 60 + 20;
  if (min >= closeMin) {
    if (dow === 5) return 'CLOSED';
    return min >= 19 * 60 ? 'OPEN' : 'CLOSED';
  }
  return 'OPEN';
}

/** Session state of CBOT grains at an instant. */
export function cbotSessionState(ms: number): CbotSessionState {
  return stateAtLocal(ms + chicagoOffsetMs(ms));
}

/**
 * Minutes the market was open in (fromMs, toMs]. Counted at 1-minute resolution; null when the span exceeds
 * `maxSpanMs` (a gap that long is stale regardless of hours).
 */
export function cbotOpenMsBetween(fromMs: number, toMs: number, maxSpanMs = 7 * 24 * 60 * MIN): number | null {
  if (!(toMs > fromMs)) return 0;
  if (toMs - fromMs > maxSpanMs) return null;
  let open = 0;
  let offset = chicagoOffsetMs(fromMs);
  let offsetAt = fromMs;
  for (let t = Math.floor(fromMs / MIN) * MIN; t < toMs; t += MIN) {
    if (t - offsetAt >= 6 * 60 * MIN) {
      offset = chicagoOffsetMs(t);
      offsetAt = t;
    }
    const overlap = Math.min(toMs, t + MIN) - Math.max(fromMs, t);
    if (overlap > 0 && stateAtLocal(t + offset) === 'OPEN') open += overlap;
  }
  return open;
}
