import { formatTimestampInZone } from './time';

export interface SignalProvenanceView {
  asOf?: string | null;
  source?: string | null;
  timeframe?: string | null;
}

/** Returns formatted pieces for the provenance line, or null when the server sent no asOf (old payload / no data). */
export function formatSignalProvenance(
  p: SignalProvenanceView | null | undefined,
  fallbackTimeframe: string
): { timeframe: string; asOf: string; source: string } | null {
  if (!p?.asOf) return null;
  const asOf = formatTimestampInZone(p.asOf);
  if (asOf === 'INVALID_TIMESTAMP' || asOf === 'NO_TIMESTAMP') return null;
  return { timeframe: p.timeframe || fallbackTimeframe, asOf, source: p.source || '?' };
}
