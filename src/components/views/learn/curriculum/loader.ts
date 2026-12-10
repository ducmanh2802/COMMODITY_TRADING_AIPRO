import { buildLevels, COURSE_LEVEL_IDS, LEVEL_ALIASES, rawLevelsFor, type RawLevelId } from './structure';
import type { Lesson, Level } from './types';

// Full lesson bodies, quizzes and figure ids live in per-file chunks; they are fetched on demand.
const RAW_LOADERS: Record<RawLevelId, () => Promise<Level>> = {
  l1: () => import('./level1').then((m) => m.LEVEL1),
  l2: () => import('./level2').then((m) => m.LEVEL2),
  l3: () => import('./level3').then((m) => m.LEVEL3),
  l4: () => import('./level4').then((m) => m.LEVEL4),
  l5: () => import('./level5').then((m) => m.LEVEL5),
  l6: () => import('./level6').then((m) => m.LEVEL6),
  l7: () => import('./level7').then((m) => m.LEVEL7),
  l8: () => import('./level8').then((m) => m.LEVEL8),
  l9: () => import('./level9').then((m) => m.LEVEL9),
  l10: () => import('./level10').then((m) => m.LEVEL10),
};

async function buildLevel(levelId: string): Promise<Level> {
  if (!COURSE_LEVEL_IDS.includes(levelId)) throw new Error(`Unknown level ${levelId}`);
  const [{ withExtras }, raws] = await Promise.all([import('./extras'), Promise.all(rawLevelsFor(levelId).map((id) => RAW_LOADERS[id]()))]);
  const byId = new Map<string, Lesson>(raws.flatMap((lvl) => lvl.lessons.map((l) => [l.id, withExtras(l)] as const)));
  return buildLevels([levelId], (id) => byId.get(id))[0];
}

const cache = new Map<string, Promise<Level>>();

export function loadLevel(levelId: string): Promise<Level> {
  const id = LEVEL_ALIASES[levelId] ?? levelId;
  let p = cache.get(id);
  if (!p) {
    p = buildLevel(id);
    // Allow a retry after a failed chunk fetch.
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

/** Loads several levels, returned in the order requested. */
export function loadLevels(levelIds: readonly string[]): Promise<Level[]> {
  return Promise.all(levelIds.map(loadLevel));
}

export const LEVEL_IDS: readonly string[] = COURSE_LEVEL_IDS;
