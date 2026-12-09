/**
 * Legacy symbol aliases. The MXV rubber contract (OSE RSS3 Rubber) has code TRU on the official MXV page
 * (https://en.mxv.com.vn/product/softs-and-other-raw-material/rss3-rubber.html). The app first used JRU,
 * which is a Refinitiv RIC root, not an MXV code. Stored ids (watchlists, localStorage, DB rows, URLs) that
 * still say JRU keep resolving through this map; nothing stored is migrated. Internal instrument id
 * stays `MXV:JRU`.
 */
export const LEGACY_SYMBOL_ALIASES: Readonly<Record<string, string>> = {
  JRU: 'TRU',
};

/** Alias for ids that carry an exchange prefix, mapped to the stable internal instrument id. */
export const LEGACY_INSTRUMENT_ID_ALIASES: Readonly<Record<string, string>> = {
  'MXV:TRU': 'MXV:JRU',
};

/** Returns the canonical (current) symbol for a possibly legacy one; other symbols pass through unchanged. */
export function canonicalSymbol(symbol: string): string {
  const key = symbol.trim().toUpperCase();
  return LEGACY_SYMBOL_ALIASES[key] ?? symbol.trim();
}

/** Resolves a user-supplied id/symbol to the form instrument lookups understand (uppercase). */
export function resolveSymbolAlias(idOrSymbol: string): string {
  const key = idOrSymbol.trim().toUpperCase();
  return LEGACY_INSTRUMENT_ID_ALIASES[key] ?? LEGACY_SYMBOL_ALIASES[key] ?? key;
}
