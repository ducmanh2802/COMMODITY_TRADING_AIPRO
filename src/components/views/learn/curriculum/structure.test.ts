import test from 'node:test';
import assert from 'node:assert/strict';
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
import { CURRICULUM } from './index';
import { LESSON_ALIASES, rawLevelsFor, resolveLessonId } from './structure';
import { loadLevel } from './loader';
import { migrateLessonIds } from '../../../../contexts/AcademyContext';
import { parseReview } from '../review';

const RAW_IDS = [LEVEL1, LEVEL2, LEVEL3, LEVEL4, LEVEL5, LEVEL6, LEVEL7, LEVEL8, LEVEL9, LEVEL10].flatMap((l) => l.lessons.map((x) => x.id));
const COURSE_IDS = new Set(CURRICULUM.flatMap((l) => l.lessons.map((x) => x.id)));

test('every authored lesson is either shown or merged into a shown lesson, exactly once', () => {
  const placed = [...COURSE_IDS, ...Object.keys(LESSON_ALIASES)];
  assert.equal(new Set(placed).size, placed.length, 'a lesson is placed twice');
  assert.deepEqual([...placed].sort(), [...RAW_IDS].sort());
  for (const [from, to] of Object.entries(LESSON_ALIASES)) assert.ok(COURSE_IDS.has(to), `${from} -> ${to} missing`);
});

test('merged lessons keep merged-in content as deep sections', () => {
  const l = CURRICULUM.flatMap((x) => x.lessons).find((x) => x.id === 'l5-case-wti-negative');
  assert.ok(l?.deep);
  assert.equal(l.deep.length, 2);
  assert.ok(l.deep.every((d) => d.body.length > 0));
  assert.ok(l.quiz.length <= 8 && l.quiz.length >= 3);
});

test('lazy loader builds the same lessons as the eager curriculum', async () => {
  for (const lvl of CURRICULUM) {
    const lazy = await loadLevel(lvl.id);
    assert.deepEqual(lazy.lessons.map((x) => x.id), lvl.lessons.map((x) => x.id));
    assert.ok(rawLevelsFor(lvl.id).length >= 1);
  }
  assert.equal((await loadLevel('l9')).id, 'l7', 'old level ids resolve');
});

test('progress migration merges done, best, notes and bookmarks onto surviving ids', () => {
  const out = migrateLessonIds({
    lessons: { 'l9-money': { done: true, best: 60 }, 'l5-sizing': { best: 80 }, 'l1-commodity': { done: true } },
    checklist: {},
    notes: { 'l9-money': 'b', 'l5-sizing': 'a' },
    bookmarked: ['l9-money', 'l5-sizing', 'l10-ready'],
  });
  assert.deepEqual(out.lessons['l5-sizing'], { done: true, best: 80 });
  assert.equal(out.lessons['l9-money'], undefined);
  assert.deepEqual(out.lessons['l1-commodity'], { done: true });
  assert.ok(out.notes?.['l5-sizing']?.includes('a') && out.notes['l5-sizing'].includes('b'));
  assert.deepEqual(out.bookmarked, ['l5-sizing', 'l7-roadmap']);
  assert.deepEqual(migrateLessonIds(out), out, 'idempotent');
});

test('review items of merged lessons move to the surviving lesson', () => {
  const raw = JSON.stringify({ version: 1, items: { 'l9-money:abc': { lessonId: 'l9-money', qHash: 'abc', box: 2, due: 5 } } });
  const st = parseReview(raw);
  assert.deepEqual(st, { 'l5-sizing:abc': { id: 'l5-sizing:abc', lessonId: 'l5-sizing', qHash: 'abc', box: 2, due: 5 } });
  assert.equal(resolveLessonId('l1-pnl'), 'l1-pnl');
});

function lessonTexts(l: (typeof CURRICULUM)[number]['lessons'][number]): string[] {
  return [
    l.title,
    l.objective,
    ...l.body,
    ...(l.textExample ? [l.textExample] : []),
    ...(l.examples ?? []).flatMap((e) => [e.title, e.text]),
    ...l.remember,
    ...l.quiz.flatMap((q) => [q.q, ...q.options, q.why]),
    ...(l.checklist ?? []).map((c) => c.text),
    ...(l.uncertain ?? []),
    ...(l.deep ?? []).flatMap((d) => [d.title, ...d.body, ...(d.textExample ? [d.textExample] : [])]),
  ];
}

test('visible text never refers to levels that no longer exist', () => {
  const maxLevel = CURRICULUM.length;
  for (const lvl of CURRICULUM) {
    for (const l of lvl.lessons) {
      for (const t of lessonTexts(l)) {
        for (const m of t.matchAll(/c[ấa]p\s+(\d+)(?:\s*(?:[–-]|đến)\s*(\d+))?/gi)) {
          const nums = [m[1], m[2]].filter(Boolean).map(Number);
          assert.ok(nums.every((n) => n >= 1 && n <= maxLevel), `${l.id}: refers to "${m[0]}" but the course has ${maxLevel} levels`);
        }
        assert.ok(!/\bl(?:9|10)-[a-z]/.test(t), `${l.id}: raw old lesson id in visible text`);
      }
    }
  }
});

test('deep sections never repeat a paragraph of the main body or of another deep section', () => {
  for (const l of CURRICULUM.flatMap((x) => x.lessons)) {
    const seen = new Set(l.body.map((p) => p.trim().toLowerCase()));
    for (const d of l.deep ?? []) {
      for (const p of d.body) {
        const k = p.trim().toLowerCase();
        assert.ok(!seen.has(k), `${l.id}: duplicate paragraph in deep "${d.title}": ${p.slice(0, 60)}`);
        seen.add(k);
      }
    }
  }
});

test('quiz questions inside one lesson are unique', () => {
  for (const l of CURRICULUM.flatMap((x) => x.lessons)) {
    const qs = l.quiz.map((q) => q.q.trim().toLowerCase());
    assert.equal(new Set(qs).size, qs.length, `${l.id}: duplicate quiz question`);
  }
});
