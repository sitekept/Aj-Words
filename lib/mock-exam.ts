// « Examen de test »: a timed mock exam per exam (AMIRNET, YAEL), drawn from
// every bundled list of that exam, ending with an ESTIMATED score on the
// official 50–150 scale. Pure module: it only picks questions, sums the clock
// and maps a raw score; it never saves anything — a mock exam records no SRS
// progress, no test history and no grade. Runtime imports are relative with a
// `.ts` extension so `node --test` can load it (see lib/quiz-options.ts).

import { examPaceFor } from "./exams.ts";
import type { ExamId } from "./exams.ts";
import type { ListSection } from "./list-sections.ts";

export interface MockExamSlot {
  section: ListSection;
  count: number;
}

// Why these sections and these counts. The real AMIRNET and YAEL ask two
// verbal question types this app trains: sentence completion and restatement
// (NITE, see lib/sources.ts). Sentence completion comes first in the real
// test, so it comes first here, then restatement. Vocabulary and connectors
// have no question type of their own in the real exam: they stand in for what
// sentence completion actually tests (knowing the word, reading the logical
// link), so they close the exam with a few questions each.
// AMIRNET: 20 questions. YAEL: 22 — one real YAEL series
// (EXAMS.yael.seriesLength).
export const MOCK_EXAM_BLUEPRINT: Record<ExamId, readonly MockExamSlot[]> = {
  amirnet: [
    { section: "completion", count: 8 },
    { section: "restatement", count: 4 },
    { section: "vocabulary", count: 5 },
    { section: "connectors", count: 3 }
  ],
  yael: [
    { section: "completion", count: 8 },
    { section: "restatement", count: 6 },
    { section: "vocabulary", count: 5 },
    { section: "connectors", count: 3 }
  ]
};

/** Number of questions the blueprint asks for `exam`. */
export const mockExamLength = (exam: ExamId): number =>
  MOCK_EXAM_BLUEPRINT[exam].reduce((sum, slot) => sum + slot.count, 0);

export interface MockExamQuestion<I> {
  /** The bundled list the card comes from. */
  listId: string;
  /** The section of that list — drives the question's pace. */
  section: ListSection;
  item: I;
}

export interface MockExamList<I> {
  id: string;
  exam?: unknown;
  section?: unknown;
  items: readonly I[];
}

export interface MockExamItem {
  id: string;
  word: string;
  translation: string;
}

const isUsableItem = (item: MockExamItem): boolean =>
  Boolean(item) &&
  typeof item.id === "string" &&
  item.id.length > 0 &&
  typeof item.word === "string" &&
  item.word.trim().length > 0 &&
  typeof item.translation === "string" &&
  item.translation.trim().length > 0;

/** An index in [0, upper], safe against a `random` that returns 1, NaN or out of range. */
const randomIndex = (random: () => number, upper: number): number => {
  const value = random();
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(upper, Math.floor(value * (upper + 1)));
};

/** Fisher–Yates on a copy, with the injected `random`. */
const shuffled = <T>(values: readonly T[], random: () => number): T[] => {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomIndex(random, i);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

/**
 * Removes and returns `count` entries drawn uniformly at random from `pool`
 * (partial Fisher–Yates; `pool` is mutated: what remains is the leftover).
 */
const drawFrom = <T>(pool: T[], count: number, random: () => number): T[] => {
  const take = Math.max(0, Math.min(count, pool.length));
  for (let i = 0; i < take; i += 1) {
    const j = i + randomIndex(random, pool.length - 1 - i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.splice(0, take);
};

/**
 * Draws one mock exam for `exam` from `lists` (pass every bundled list; lists
 * of the other exam, or without a section of the blueprint, are ignored).
 *
 * - Each blueprint slot draws `count` distinct cards uniformly at random from
 *   all the exam's lists of that section. Cards without a word or a
 *   translation are skipped.
 * - A section short of cards gives all it has; the missing questions are drawn
 *   from the other sections' leftovers, so the exam keeps the blueprint length
 *   whenever the exam has enough cards overall. A topped-up card keeps its own
 *   section (and so its own pace and place).
 * - Sections come in blueprint order, shuffled inside. An item id never
 *   appears twice. An exam with no cards gives `[]`.
 */
export const buildMockExam = <I extends MockExamItem>(
  lists: readonly MockExamList<I>[],
  exam: ExamId,
  random: () => number = Math.random
): MockExamQuestion<I>[] => {
  const blueprint = MOCK_EXAM_BLUEPRINT[exam];
  const seen = new Set<string>();
  const pools = new Map<ListSection, MockExamQuestion<I>[]>();
  for (const slot of blueprint) {
    pools.set(slot.section, []);
  }

  for (const list of lists) {
    if (!list || list.exam !== exam || !Array.isArray(list.items)) {
      continue;
    }
    const pool = pools.get(list.section as ListSection);
    if (!pool) {
      continue;
    }
    for (const item of list.items) {
      if (!isUsableItem(item) || seen.has(item.id)) {
        continue;
      }
      seen.add(item.id);
      pool.push({ listId: list.id, section: list.section as ListSection, item });
    }
  }

  const picked = new Map<ListSection, MockExamQuestion<I>[]>();
  let missing = 0;
  for (const slot of blueprint) {
    const pool = pools.get(slot.section) ?? [];
    const drawn = drawFrom(pool, slot.count, random);
    picked.set(slot.section, drawn);
    missing += slot.count - drawn.length;
  }

  if (missing > 0) {
    const leftovers = blueprint.flatMap((slot) => pools.get(slot.section) ?? []);
    for (const question of drawFrom(leftovers, missing, random)) {
      picked.get(question.section)?.push(question);
    }
  }

  return blueprint.flatMap((slot) =>
    shuffled(picked.get(slot.section) ?? [], random)
  );
};

/**
 * Total time of a mock exam: each question at its section's official pace
 * (`examPaceFor`: AMIRNET 60 s, AMIRNET restatement 120 s, YAEL 55 s).
 */
export const mockExamDurationMs = (
  exam: ExamId,
  questions: readonly { section?: ListSection | null }[]
): number =>
  questions.reduce(
    (total, question) =>
      total + examPaceFor(exam, question.section).secondsPerQuestion * 1000,
    0
  );

export const MOCK_SCORE_MIN = 50;
export const MOCK_SCORE_MAX = 150;

/**
 * An ESTIMATED score on the official 50–150 scale: a straight line from
 * 0 correct (50) to all correct (150), `50 + round(100 × correct / total)`,
 * clamped to [50, 150]. This is an approximation for practice only — it is
 * NOT NITE's official conversion, which is equated separately for every test
 * form and depends on the whole exam, not on a handful of vocabulary
 * questions. A total ≤ 0 or any non-finite input gives 50.
 */
export const estimateMockScore = (correct: number, total: number): number => {
  if (!Number.isFinite(correct) || !Number.isFinite(total) || total <= 0) {
    return MOCK_SCORE_MIN;
  }
  const ratio = Math.min(1, Math.max(0, correct / total));
  const score = MOCK_SCORE_MIN + Math.round((MOCK_SCORE_MAX - MOCK_SCORE_MIN) * ratio);
  return Math.min(MOCK_SCORE_MAX, Math.max(MOCK_SCORE_MIN, score));
};

/** UI title of the mock exam, e.g. « Examen de test — AMIRNET ». */
export const mockExamLabel = (exam: ExamId): string =>
  `Examen de test — ${exam.toUpperCase()}`;
