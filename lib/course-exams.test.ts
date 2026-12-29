// The real papers of lib/course-exams/, checked question by question. The
// numbers themselves are recomputed outside the app, when a paper is written:
// what is guarded here is what a script can see.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { reorderedPart } from "./bidi-text.ts";
import { findFrench } from "./bundle-language-rules.ts";
import {
  FIXED_OPTIONS,
  NONE_OPTION,
  buildCourseExam,
  courseExamId,
  courseExamOptions,
  courseExamTexts,
  earlierPrompts,
  questionText,
  type CourseExamPaper
} from "./course-exams.ts";
import { courseExamPapers } from "./course-exam-papers.ts";
import { getBuiltinList, builtinListsFor } from "./builtin-vocabulary.ts";
import { authoredDistractors, isRestatementItem, isVerdictItem } from "./quiz-options.ts";
import { parseRichText } from "./rich-text.ts";
import { LOCALES, type Locale } from "./locale.ts";

const katex = createRequire(import.meta.url)("katex") as {
  renderToString: (tex: string, options: { throwOnError: boolean }) => string;
};

const HEBREW = /[א-ת]/;
/** Words, as opposed to a number, a unit sign or a formula. */
const hasWords = (text: string) =>
  /\p{L}{2,}/u.test(text.replace(/\$[^$]*\$/g, " "));

const isMicro = (paper: CourseExamPaper) => paper.listPrefix === "perso-micro-";

// Every file of the folder is read, wired or not, so a paper being written is
// checked too.
const folder = new URL("./course-exams/", import.meta.url);
const files = readdirSync(folder).filter((name) => /^[a-z0-9-]+\.json$/.test(name));
const papers = files.map(
  (name) => JSON.parse(readFileSync(new URL(name, folder), "utf8")) as CourseExamPaper
);

test("the fixed wordings keep their order, after the shuffled options", () => {
  const reversed = <T,>(values: T[]) => [...values].reverse();
  assert.deepEqual(
    courseExamOptions({ word: "Faux", distractors: ["On ne peut pas savoir", "Vrai"] }, reversed),
    ["Vrai", "Faux", "On ne peut pas savoir"]
  );
  assert.deepEqual(
    courseExamOptions(
      { word: "74", distractors: [NONE_OPTION.fr, "Impossible à calculer avec ces données", "71"] },
      reversed
    ),
    ["71", "74", "Impossible à calculer avec ces données", NONE_OPTION.fr]
  );
});

test("a question moved by « Passer » brings back the ones it relies on", () => {
  const paper = courseExamPapers.find(({ id }) => id === "micro-2026-a")!;
  const { list, contexts } = buildCourseExam(paper, "fr", "Cours");
  const ids = list.items.map((item) => item.id);
  const group = paper.questions.filter((question) => question.group === paper.groups[0].id);
  // In the paper's order: just read, nothing to repeat.
  assert.deepEqual(earlierPrompts(list.items, contexts, ids.slice(0, 2), ids[2]), []);
  // Asked after the rest: the questions before it on the same data, no other.
  const others = ids.filter((id) => id !== ids[2]);
  assert.deepEqual(
    earlierPrompts(list.items, contexts, others, ids[2]),
    group.slice(0, 2).map((question) => question.fr.prompt)
  );
  assert.deepEqual(earlierPrompts(list.items, contexts, ids.slice(1), ids[0]), []);
});

test("every paper of the folder is in the app, once", () => {
  assert.deepEqual(
    courseExamPapers.map((paper) => `${paper.id}.json`).sort(),
    files.sort()
  );
  for (const paper of courseExamPapers) {
    assert.ok(
      builtinListsFor("fr").some((list) => list.id.startsWith(paper.listPrefix)),
      `${paper.id}: no list starts with ${paper.listPrefix}`
    );
    assert.equal(getBuiltinList(courseExamId(paper.id), "fr") ?? null, null);
  }
});

for (const paper of papers) {
  test(`${paper.id}: the length of its model, groups in one piece`, () => {
    // Questions and minutes of the past papers. Micro-economics: 20 (21 once) in
    // 2 h 30, 17 in 2 h. Statistics: 16 to 20, always in 2 h 30.
    const minutes: Record<number, number> = isMicro(paper)
      ? { 17: 120, 20: 150, 21: 150 }
      : { 16: 150, 19: 150, 20: 150 };
    assert.equal(paper.minutes, minutes[paper.questions.length]);
    const ids = paper.groups.map((group) => group.id);
    assert.equal(new Set(ids).size, ids.length);
    const order = paper.questions
      .map((question) => question.group)
      .filter((group, index, all) => group !== undefined && group !== all[index - 1]);
    assert.deepEqual(order, ids, "groups follow the questions, each in one run");
    for (const group of paper.groups) {
      assert.equal(group.fr.length, group.he.length, `${group.id}: same blocks`);
      for (const block of [...group.fr, ...group.he]) {
        if (typeof block !== "string") {
          assert.ok(block.head.length <= 5, "a table fits a phone");
          for (const row of block.rows) assert.equal(row.length, block.head.length);
        }
      }
    }
  });

  test(`${paper.id}: distinct options in both languages, as many as in its model`, () => {
    const none = { fr: 0, he: 0 };
    for (const locale of LOCALES) {
      const exam = buildCourseExam(paper, locale, "Cours");
      paper.questions.forEach((question, index) => {
        const item = exam.list.items[index];
        const where = `${paper.id} question ${index + 1} (${locale})`;
        const options = courseExamOptions(item);
        if (isMicro(paper)) {
          assert.equal(options.length, 5, where);
        } else {
          assert.ok(options.length >= 3 && options.length <= 6, where);
          assert.equal(options.length === 3, isVerdictItem(item), `${where}: three = the verdicts`);
        }
        assert.equal(options.length, question.fr.traps.length + 1, `${where}: same in both languages`);
        assert.equal(authoredDistractors(item).length, options.length - 1, where);
        assert.ok(isRestatementItem(item), `${where}: choice only`);
        if (options.includes(NONE_OPTION[locale])) {
          none[locale] += 1;
          assert.equal(options.at(-1), NONE_OPTION[locale], where);
        }
        const leftSides = options
          .filter((option) => !FIXED_OPTIONS[locale].includes(option))
          .map((option) => /^\$([^$=]*?)=/.exec(option)?.[1].replace(/\s/g, "") ?? null);
        // No free option at all: a question made of fixed wordings only.
        if (leftSides.length) {
          assert.equal(new Set(leftSides).size, 1, `${where}: same left-hand side everywhere, or none`);
        }
        assert.ok(item.note && item.note.length > 20, `${where}: explained`);
        if (locale === "he") {
          assert.ok(HEBREW.test(item.translation), where);
          assert.ok(HEBREW.test(item.note ?? ""), where);
          for (const option of options) {
            if (hasWords(option)) assert.ok(HEBREW.test(option), `${where}: « ${option} »`);
          }
          // Words in the options are translated, numbers are shared.
          assert.equal(
            question.he.answer === undefined,
            question.he.traps === undefined,
            `${where}: answer and traps together`
          );
        }
      });
    }
    assert.equal(none.fr, none.he);
    assert.ok(none.fr <= 3, "« none of the above » stays rare");
  });

  test(`${paper.id}: markup compiles, no French in Hebrew, no « vous »`, () => {
    for (const locale of LOCALES) {
      for (const text of courseExamTexts(paper, locale)) {
        assert.ok(text.trim() === text && text, `« ${text} »`);
        assert.ok(!/[֑-ׇ]/.test(text), `vowels in « ${text} »`);
        assert.ok(!/____/.test(text));
        for (const segment of parseRichText(text)) {
          if (segment.kind === "math") {
            katex.renderToString(segment.value, { throwOnError: true });
          } else if (segment.kind === "text") {
            assert.ok(!segment.value.includes("$"), `stray $ in « ${text} »`);
          }
        }
        assert.equal(reorderedPart(text, locale), null, `moved by the two directions: « ${text} »`);
        if (locale === "he") {
          assert.equal(findFrench(text), null, `French in « ${text} »`);
        } else {
          assert.ok(!/\b(vous|votre|vos)\b/i.test(text), text);
        }
      }
    }
  });
}
