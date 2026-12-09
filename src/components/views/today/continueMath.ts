/** Pure logic for the Today "Học tiếp" card: next unfinished lesson + level progress. Uses only the light index. */
import type { LevelMeta } from '../learn/curriculum/types';
import { gateCounts, isPendingNew } from '../learn/newLessons';

export type ContinueState =
  | { kind: 'start'; lessonId: string; title: string; levelNumber: number; done: number; total: number }
  | { kind: 'next'; lessonId: string; title: string; levelNumber: number; done: number; total: number }
  | { kind: 'complete'; levelNumber: number; done: number; total: number };

export function computeContinue(
  index: readonly LevelMeta[],
  lessons: Record<string, { done?: boolean } | undefined>
): ContinueState | null {
  const flat = index.flatMap((level) => level.lessons.map((lesson) => ({ level, lesson })));
  if (flat.length === 0) return null;
  const isDone = (id: string) => lessons[id]?.done === true;
  const anyDone = flat.some((e) => isDone(e.lesson.id));
  // Late-added lessons ("Mới") are optional catch-up: only suggested when nothing else is left.
  const nxt = flat.find((e) => !isDone(e.lesson.id) && !isPendingNew(e.lesson.id, lessons)) ?? flat.find((e) => !isDone(e.lesson.id));
  if (!nxt) {
    const last = index[index.length - 1];
    const g = gateCounts(last.lessons, lessons);
    return { kind: 'complete', levelNumber: last.number, done: g.done, total: g.total };
  }
  // Same done/total as LearnView's level gate: pending late additions are left out of the total.
  const { done, total } = gateCounts(nxt.level.lessons, lessons);
  return {
    kind: anyDone ? 'next' : 'start',
    lessonId: nxt.lesson.id,
    title: nxt.lesson.title,
    levelNumber: nxt.level.number,
    done,
    total,
  };
}
