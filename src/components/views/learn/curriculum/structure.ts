/**
 * Course structure: which raw lessons make up each level, and which lessons are merged.
 *
 * Raw lessons stay in level1..level10.ts (the authored content). This file only decides
 * the order and the merges, so index.ts (eager) and loader.ts (lazy) build the same course.
 *
 * A merged lesson keeps the primary lesson's id and core content. Each merged-in lesson
 * becomes a collapsible "Kiến thức chuyên sâu" section (`deep`), so no content is lost.
 * Old ids of merged-in lessons map to the primary id through LESSON_ALIASES, which the
 * progress, review and bookmark stores use to migrate saved data.
 */
import type { Lesson, Level } from './types';

/** Raw level file ids, as loaded by loader.ts. */
export type RawLevelId = 'l1' | 'l2' | 'l3' | 'l4' | 'l5' | 'l6' | 'l7' | 'l8' | 'l9' | 'l10';

type Entry = string | { id: string; merge: readonly string[]; title?: string; objective?: string };

interface LevelPlan {
  id: string;
  number: number;
  title: string;
  goal: string;
  lessons: readonly Entry[];
}

export const COURSE_PLAN: readonly LevelPlan[] = [
  {
    id: 'l1',
    number: 1,
    title: 'Cấp 1 — Nền tảng',
    goal: 'Hiểu hàng hoá, hợp đồng tương lai, một bước giá đáng bao nhiêu tiền, ký quỹ/đòn bẩy và cách lãi lỗ được tính.',
    lessons: [
      'l1-commodity',
      'l1-spot-futures',
      { id: 'l1-contract', merge: ['l10-contract'] },
      { id: 'l1-margin', merge: ['l10-margin'] },
      'l1-pnl',
      { id: 'l1-expiry-roll', merge: ['l10-costs'] },
      'l1-hedger-spec',
    ],
  },
  {
    id: 'l2',
    number: 2,
    title: 'Cấp 2 — Thị trường Việt Nam (MXV)',
    goal: 'Hiểu MXV là gì, giao dịch qua thành viên môi giới ra sao, giờ giấc, quy đổi USD/VND, phí, mở tài khoản và khung pháp lý.',
    lessons: [
      { id: 'l2-mxv', merge: ['l2-brokers'], title: 'MXV và các thành viên môi giới' },
      'l2-hours',
      'l2-fx-fees',
      'l2-account',
      'l2-legal',
      'l2-limits-slippage',
      'l2-margin-call',
      'l2-data-sources',
      'l2-continuous-roll',
    ],
  },
  {
    id: 'l3',
    number: 3,
    title: 'Cấp 3 — Từng nhóm hàng',
    goal: 'Hiểu cung–cầu, mùa vụ, báo cáo quan trọng và mối liên hệ Việt Nam của từng nhóm hàng chính.',
    lessons: [
      'l3-grains',
      'l3-soy',
      'l3-coffee',
      'l3-softs',
      { id: 'l3-precious', merge: ['l3-industrial'], title: 'Kim loại: vàng, bạc, bạch kim, đồng và quặng sắt' },
      { id: 'l3-oil', merge: ['l3-gas'], title: 'Năng lượng: dầu WTI, Brent và khí tự nhiên' },
    ],
  },
  {
    id: 'l4',
    number: 4,
    title: 'Cấp 4 — Phân tích',
    goal: 'Biết các cách nhìn thị trường: cơ bản, báo cáo, vĩ mô, kỹ thuật, cấu trúc kỳ hạn và spread, COT, mùa vụ và tương quan.',
    lessons: [
      'l4-fundamental',
      'l4-usda-reports',
      'l4-eia-weekly',
      'l4-dxy-fed',
      'l4-fx-vnd-pnl',
      'l4-technical',
      { id: 'l4-curve', merge: ['l4-calendar-spread'], title: 'Cấu trúc kỳ hạn và calendar spread' },
      'l4-inter-spreads',
      { id: 'l4-cot', merge: ['l4-cot-positioning'], title: 'COT: vị thế các nhóm lớn và áp lực phòng hộ' },
      { id: 'l4-seasonal', merge: ['l4-correlation'], title: 'Mùa vụ và tương quan giữa các mã' },
    ],
  },
  {
    id: 'l8',
    number: 5,
    title: 'Cấp 5 — Đọc biểu đồ: Lý thuyết Dow, Price Action, Khối lượng',
    goal: 'Hiểu ba nền tảng đọc biểu đồ cổ điển: Lý thuyết Dow (xu hướng là gì), Price Action (đọc hành vi giá qua đỉnh/đáy, hỗ trợ/kháng cự, nến) và Khối lượng + Hợp đồng mở (xác nhận sức mạnh). Đây là công cụ quan sát để học, không phải tín hiệu mua bán.',
    lessons: ['l8-dow', 'l8-price-action', 'l8-volume', 'l8-combine'],
  },
  {
    id: 'l5',
    number: 6,
    title: 'Cấp 6 — Quản trị rủi ro, phòng hộ và tâm lý',
    goal: 'Biết đo rủi ro bằng tiền, cắt lỗ, quản lý vốn, ghi và đọc nhật ký, tránh bẫy tâm lý, hiểu phòng hộ, học từ các sự cố lớn và nhận diện lừa đảo.',
    lessons: [
      { id: 'l5-sizing', merge: ['l9-money'], title: 'Khối lượng vị thế và quản lý vốn' },
      'l5-stop',
      { id: 'l5-journal', merge: ['l9-review'], title: 'Nhật ký giao dịch và tự đánh giá' },
      { id: 'l5-mistakes', merge: ['l9-psychology'], title: 'Sai lầm phổ biến và bẫy tâm lý' },
      'l5-who-profits',
      { id: 'l5-basis-hedge', merge: ['l5-hedge-vn-firms'], title: 'Phòng hộ: basis và cách doanh nghiệp Việt bán trước, mua trước' },
      {
        id: 'l5-case-wti-negative',
        merge: ['l5-case-lme-nickel', 'l5-case-cocoa-rally'],
        title: 'Ba ca nghiên cứu: dầu WTI giá âm, niken LME, ca cao 2023–2024',
        objective: 'Rút ra bài học rủi ro từ ba sự cố có thật: giá âm khi đáo hạn, sàn đình chỉ giao dịch và biến động cực mạnh.',
      },
      'l5-scam',
    ],
  },
  {
    id: 'l6',
    number: 7,
    title: 'Cấp 7 — Quy trình phân tích một mã trong ứng dụng',
    goal: 'Học cách đọc từng chỉ số ứng dụng hiển thị và quy trình 7 bước để nghiên cứu một mã. Đây là khung nghiên cứu để bạn tự quyết định, không phải khuyến nghị mua/bán.',
    lessons: [
      'l6-data-labels',
      'l6-indicators',
      { id: 'l6-trend-vote', merge: ['l6-trend-outlook'], title: 'Đọc "Xu hướng & triển vọng": bỏ phiếu, ADX, tần suất lịch sử và mức giá quan trọng' },
      { id: 'l6-process', merge: ['l6-example'], title: 'Quy trình 7 bước nghiên cứu một mã, kèm ví dụ ngô (ZC)' },
    ],
  },
  {
    id: 'l7',
    number: 8,
    title: 'Cấp 8 — Trading thực hành',
    goal: 'Đi từ "biết đọc biểu đồ" đến tự tập giao dịch có kỷ luật: vốn và kỳ vọng thực tế, setup, đa khung thời gian, kiểm thử, đặt lệnh, hai ví dụ từ A đến Z và checklist trước khi dùng tiền thật. Mọi số liệu là giả định để học, không phải lời khuyên đầu tư.',
    lessons: [
      'l9-living',
      { id: 'l7-swing', merge: ['l9-setups'], title: 'Lướt sóng: khung 7 quy tắc và 3 setup cụ thể' },
      'l9-mtf',
      { id: 'l7-backtest', merge: ['l9-expectancy'], title: 'Kỳ vọng toán học và kiểm thử bằng backtest' },
      'l9-plan',
      'l10-account',
      'l10-corn',
      'l10-robusta',
      'l10-ways',
      { id: 'l7-roadmap', merge: ['l10-ready'], title: 'Lộ trình và checklist trước khi dùng tiền thật' },
    ],
  },
];

/** Old lesson id -> id of the lesson it now lives in. */
export const LESSON_ALIASES: Readonly<Record<string, string>> = Object.fromEntries(
  COURSE_PLAN.flatMap((lvl) => lvl.lessons.flatMap((e) => (typeof e === 'string' ? [] : e.merge.map((m) => [m, e.id] as const)))),
);

/** Old level ids that no longer exist -> level that now holds their lessons. */
export const LEVEL_ALIASES: Readonly<Record<string, string>> = { l9: 'l7', l10: 'l7' };

export const resolveLessonId = (id: string): string => LESSON_ALIASES[id] ?? id;

/** Raw level file that authors a lesson id ('l10-corn' -> 'l10'). */
export const rawLevelOf = (lessonId: string): RawLevelId => lessonId.slice(0, lessonId.indexOf('-')) as RawLevelId;

const entryIds = (e: Entry): string[] => (typeof e === 'string' ? [e] : [e.id, ...e.merge]);

/** Raw level files needed to build one level of the course. */
export function rawLevelsFor(levelId: string): RawLevelId[] {
  const plan = COURSE_PLAN.find((l) => l.id === levelId);
  if (!plan) return [];
  return [...new Set(plan.lessons.flatMap(entryIds).map(rawLevelOf))];
}

const MAX_QUIZ = 8;
const MAX_REMEMBER = 6;
const MAX_EXAMPLES = 4;

const uniqBy = <T>(xs: T[], key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Primary first, then round-robin over the others, capped. Keeps every lesson represented. */
function interleave<T>(lists: T[][], cap: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < cap && lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (i < l.length && out.length < cap) out.push(l[i]);
  }
  return out;
}

const normPara = (t: string): string => t.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Drops merged-in paragraphs that repeat (word for word) a paragraph already shown in the
 * main body or an earlier deep section. Figure anchors are re-indexed so they stay in place.
 */
function dedupeDeep(o: Lesson, seen: Set<string>): { body: string[]; figureAt?: Record<string, number> } {
  const keep = o.body.map((p) => {
    const k = normPara(p);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (keep.every(Boolean)) return { body: o.body, figureAt: o.figureAt };
  const body = o.body.filter((_, i) => keep[i]);
  const figureAt = o.figureAt
    ? Object.fromEntries(
        Object.entries(o.figureAt).map(([id, at]) => [id, Math.max(0, Math.min(body.length - 1, keep.slice(0, at + 1).filter(Boolean).length - 1))]),
      )
    : undefined;
  return { body, figureAt };
}

export function mergeLessons(primary: Lesson, others: Lesson[], opts: { title?: string; objective?: string } = {}): Lesson {
  const all = [primary, ...others];
  const seenParas = new Set(primary.body.map(normPara));
  const merged: Lesson = {
    ...primary,
    title: opts.title ?? primary.title,
    objective: opts.objective ?? primary.objective,
    remember: uniqBy(interleave(all.map((l) => l.remember), MAX_REMEMBER * 2), (r) => r).slice(0, MAX_REMEMBER),
    quiz: uniqBy(interleave(all.map((l) => l.quiz), MAX_QUIZ * 2), (x) => x.q).slice(0, MAX_QUIZ),
    sources: uniqBy(all.flatMap((l) => l.sources), (s) => s.url + s.label),
    deep: [
      ...(primary.deep ?? []),
      ...others.map((o) => {
        const d = dedupeDeep(o, seenParas);
        return {
        title: o.title,
        body: d.body,
        ...(o.figures ? { figures: o.figures } : {}),
        ...(d.figureAt ? { figureAt: d.figureAt } : {}),
        ...(o.textExample ? { textExample: o.textExample } : {}),
        ...(o.example && primary.example ? { example: o.example } : {}),
        ...(o.diagram && primary.diagram ? { diagram: o.diagram } : {}),
        };
      }),
    ],
  };
  const examples = interleave(all.map((l) => l.examples ?? []), MAX_EXAMPLES);
  if (examples.length) merged.examples = examples;
  const links = uniqBy(all.flatMap((l) => l.links ?? []), (x) => x.module);
  if (links.length) merged.links = links;
  const instrumentIds = [...new Set(all.flatMap((l) => l.instrumentIds ?? []))];
  if (instrumentIds.length) merged.instrumentIds = instrumentIds;
  const checklist = uniqBy(all.flatMap((l) => l.checklist ?? []), (c) => c.text);
  if (checklist.length) merged.checklist = checklist;
  const uncertain = [...new Set(all.flatMap((l) => l.uncertain ?? []))];
  if (uncertain.length) merged.uncertain = uncertain;
  const videos = uniqBy(all.flatMap((l) => l.videos ?? []), (v) => v.url);
  if (videos.length) merged.videos = videos;
  // Primary has no calculator/example/diagram of its own: borrow the first merged-in one.
  const firstWith = <K extends keyof Lesson>(k: K) => others.find((o) => o[k] !== undefined)?.[k];
  if (!merged.calculator) merged.calculator = firstWith('calculator');
  if (!merged.example) merged.example = firstWith('example');
  if (!merged.diagram) merged.diagram = firstWith('diagram');
  for (const k of ['calculator', 'example', 'diagram'] as const) if (merged[k] === undefined) delete merged[k];
  return merged;
}

/** Builds course levels from raw lessons. `lookup` must know every lesson id the levels need. */
export function buildLevels(levelIds: readonly string[], lookup: (id: string) => Lesson | undefined): Level[] {
  const need = (id: string): Lesson => {
    const l = lookup(id);
    if (!l) throw new Error(`Lesson ${id} missing from raw curriculum`);
    return l;
  };
  return levelIds.map((levelId) => {
    const plan = COURSE_PLAN.find((p) => p.id === levelId);
    if (!plan) throw new Error(`Unknown level ${levelId}`);
    return {
      id: plan.id,
      number: plan.number,
      title: plan.title,
      goal: plan.goal,
      lessons: plan.lessons.map((e) =>
        typeof e === 'string' ? need(e) : mergeLessons(need(e.id), e.merge.map(need), { title: e.title, objective: e.objective }),
      ),
    };
  });
}

export const COURSE_LEVEL_IDS: readonly string[] = COURSE_PLAN.map((l) => l.id);
