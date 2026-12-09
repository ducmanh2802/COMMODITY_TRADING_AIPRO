/** Stable machine reason codes for "no trend outlook" results. English text stays for logs; the UI translates the code. */
export const TREND_REASON_CODES = ['NO_CANDLES', 'INVALID_CANDLES', 'TOO_FEW_BARS', 'NO_INSTRUMENT_DATA', 'LOAD_FAILED'] as const;
export type TrendReasonCode = (typeof TREND_REASON_CODES)[number];

export function isTrendReasonCode(v: unknown): v is TrendReasonCode {
  return typeof v === 'string' && (TREND_REASON_CODES as readonly string[]).includes(v);
}

/** i18n key for a reason code; unknown/missing codes fall back to the generic "no data" text (never raw English). */
export function trendReasonKey(code: unknown): `trr.${TrendReasonCode}` {
  return `trr.${isTrendReasonCode(code) ? code : 'NO_INSTRUMENT_DATA'}`;
}
