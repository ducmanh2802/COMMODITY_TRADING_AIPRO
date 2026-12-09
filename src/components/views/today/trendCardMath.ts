import type { TrendBoardRow } from '../../../shared/types/analysis';

export interface TrendCardSummary {
  counts: { up: number; down: number; sideways: number; total: number };
  /** Strongest readings by |score| (ties: symbol A-Z). */
  top: TrendBoardRow[];
  /** Rows for the user's watchlist symbols, in watchlist order, only those with a vote. */
  watch: TrendBoardRow[];
}

const usable = (r: TrendBoardRow): r is TrendBoardRow & { vote: NonNullable<TrendBoardRow['vote']> } => r.hasData && r.vote !== null;

/** Pure: counts per label, top-N by |score| and watchlist rows. Rows without verified data are ignored. */
export function summarizeTrend(rows: readonly TrendBoardRow[], watchSymbols: readonly string[] = [], topN = 3): TrendCardSummary {
  const ok = rows.filter(usable);
  const counts = {
    up: ok.filter((r) => r.vote.label === 'UP').length,
    down: ok.filter((r) => r.vote.label === 'DOWN').length,
    sideways: ok.filter((r) => r.vote.label === 'SIDEWAYS').length,
    total: ok.length,
  };
  const top = [...ok]
    .sort((a, b) => Math.abs(b.vote.score) - Math.abs(a.vote.score) || a.symbol.localeCompare(b.symbol))
    .slice(0, Math.max(0, topN));
  const bySym = new Map(ok.map((r) => [r.symbol, r]));
  const seen = new Set<string>();
  const watch: TrendBoardRow[] = [];
  for (const s of watchSymbols) {
    const r = bySym.get(s);
    if (r && !seen.has(s)) {
      seen.add(s);
      watch.push(r);
    }
  }
  return { counts, top, watch };
}
