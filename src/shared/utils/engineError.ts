/**
 * Backtest / Strategy Lab engines return English `error` text. The UI never shows it raw: this classifies the
 * known messages into a stable code that maps to an i18n key (`ee.<CODE>`). Unknown text -> OTHER (generic).
 */
export type EngineErrorCode = 'SPECS_UNVERIFIED' | 'INVALID_PARAMS' | 'TOO_FEW_BARS' | 'TOO_FEW_TRADES' | 'INVALID_SETTINGS' | 'OTHER';

const RULES: Array<[RegExp, EngineErrorCode]> = [
  [/contract specifications .* not verified/i, 'SPECS_UNVERIFIED'],
  [/insufficient validated|not enough bars|no candles|not enough closed/i, 'TOO_FEW_BARS'],
  [/need at least \d+ trades/i, 'TOO_FEW_TRADES'],
  [/invalid strategy parameters|unknown parameter|grid (for|has)/i, 'INVALID_PARAMS'],
  [/must be (an integer|between|positive)/i, 'INVALID_SETTINGS'],
];

export const ENGINE_ERROR_CODES: readonly EngineErrorCode[] = ['SPECS_UNVERIFIED', 'INVALID_PARAMS', 'TOO_FEW_BARS', 'TOO_FEW_TRADES', 'INVALID_SETTINGS', 'OTHER'];
export const isEngineErrorCode = (v: unknown): v is EngineErrorCode => typeof v === 'string' && (ENGINE_ERROR_CODES as readonly string[]).includes(v);

export function classifyEngineError(text: unknown): EngineErrorCode {
  const s = typeof text === 'string' ? text : '';
  for (const [re, code] of RULES) if (re.test(s)) return code;
  return 'OTHER';
}

/** Server-set machine `errorCode` wins; the English-text regex is only a fallback for old/unknown responses. */
export const engineErrorKey = (text: unknown, errorCode?: unknown): `ee.${EngineErrorCode}` =>
  `ee.${isEngineErrorCode(errorCode) ? errorCode : classifyEngineError(text)}`;

/** Adds `errorCode` to an engine result that failed with an `error` text (server side, single place). */
export function withEngineErrorCode<T extends { error?: string; valid?: boolean }>(result: T): T & { errorCode?: EngineErrorCode } {
  if (result && result.valid === false && typeof result.error === 'string') {
    return { ...result, errorCode: classifyEngineError(result.error) };
  }
  return result;
}
