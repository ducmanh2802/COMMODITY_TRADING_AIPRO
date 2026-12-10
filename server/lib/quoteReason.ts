/**
 * The "<KEY> not configured" licensing note describes a feed that produced NO price. Once a fallback
 * (Yahoo delayed, FRED benchmark, stored history) supplied the price, that note is misleading and must
 * not travel with it. Pure helpers, no I/O.
 */

/** Matches the sentence(s) of the unconfigured-provider note (CME_DATAMINE_API_KEY etc.). */
const UNCONFIGURED_NOTE_RE =
  /(?:DATA_UNAVAILABLE\s*[—-]\s*)?[A-Z0-9_]*_API_KEY not configured[^.|]*\.?(?:\s*Official licensing required[^.|]*\.?)?/gi;

/** Removes the unconfigured-provider note from a reason; returns null when nothing else remains. */
export function stripUnconfiguredNote(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const cleaned = reason.replace(UNCONFIGURED_NOTE_RE, '').replace(/\s{2,}/g, ' ').replace(/^[\s|;,]+|[\s|;,]+$/g, '');
  return cleaned.length > 0 ? cleaned : null;
}

/** Describes the stored-history source actually used when no live quote price exists. */
export function historyFallbackNote(source: string | null | undefined, asOf: string | null): string {
  const src = source && source !== 'NONE' ? source : 'dữ liệu lịch sử đã lưu';
  return `Giá đóng cửa gần nhất${asOf ? ` (${asOf})` : ''} từ ${src}; không phải giá trực tiếp.`;
}
