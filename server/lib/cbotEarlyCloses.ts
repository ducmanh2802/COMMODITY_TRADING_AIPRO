/**
 * CBOT grain early (abbreviated) closes, Chicago wall clock. Key: trade date YYYY-MM-DD, value: "HH:MM" CT.
 *
 * EMPTY ON PURPOSE (task D23, checked 2026-12-11): cmegroup.com resets automated connections (ECONNRESET on
 * https://www.cmegroup.com/trading-hours.html and https://www.cmegroup.com/tools-information/holiday-calendar.html),
 * so no official early-close date/time could be retrieved. Nothing is guessed.
 * TODO: fill from the CME Group holiday calendar / Globex holiday notices, one entry per date with the
 * grain-specific close time, e.g. '2027-11-26': '12:05', and add a source URL + retrieval date here.
 * The evening session before an early-close day opens normally (unless a notice says otherwise).
 * The holiday calendar itself (CME_US) is PROJECTED, not verified: src/shared/contracts/holidays/usExchange.ts.
 */
export const CBOT_EARLY_CLOSES: Record<string, string> = {};

export function earlyCloseMinute(isoDate: string): number | null {
  const v = CBOT_EARLY_CLOSES[isoDate];
  const m = v ? /^(\d{2}):(\d{2})$/.exec(v) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
