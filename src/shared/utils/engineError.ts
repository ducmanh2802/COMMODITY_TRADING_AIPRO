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

export function classifyEngineError(text: unknown): EngineErrorCode {
  const s = typeof text === 'string' ? text : '';
  for (const [re, code] of RULES) if (re.test(s)) return code;
  return 'OTHER';
}

export const engineErrorKey = (text: unknown): `ee.${EngineErrorCode}` => `ee.${classifyEngineError(text)}`;
