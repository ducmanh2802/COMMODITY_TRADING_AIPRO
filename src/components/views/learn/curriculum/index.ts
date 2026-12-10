import { LEVEL1 } from './level1';
import { LEVEL2 } from './level2';
import { LEVEL3 } from './level3';
import { LEVEL4 } from './level4';
import { LEVEL5 } from './level5';
import { LEVEL6 } from './level6';
import { LEVEL7 } from './level7';
import { LEVEL8 } from './level8';
import { LEVEL9 } from './level9';
import { LEVEL10 } from './level10';
import { withExtras } from './extras';
import { buildLevels, COURSE_LEVEL_IDS } from './structure';
import type { Lesson, Level } from './types';

export type { Level, Lesson, QuizQuestion, Source, CalculatorId, ExampleCalc, DeepSection } from './types';

/** All authored lessons (with extras), keyed by original id. */
const RAW = new Map<string, Lesson>(
  [LEVEL1, LEVEL2, LEVEL3, LEVEL4, LEVEL5, LEVEL6, LEVEL7, LEVEL8, LEVEL9, LEVEL10].flatMap((lvl) => lvl.lessons.map((l) => [l.id, withExtras(l)] as const)),
);

/** The course as shown to learners: 8 levels, related lessons merged (see structure.ts). */
export const CURRICULUM: Level[] = buildLevels(COURSE_LEVEL_IDS, (id) => RAW.get(id));
