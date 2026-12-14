import test from "node:test";
import assert from "node:assert/strict";
import { checkAnswer, foldAnswer, getAcceptedAnswers, synonymSegments } from "./answer-matching.ts";
import { builtinListsFor, isListVisibleIn } from "./builtin-vocabulary.ts";
import { LOCALES } from "./locale.ts";
import {
  answerRequiresChoice,
  gradedAnswerFor,
  hasAuthoredOptions,
  isClozeItem,
  isRestatementItem,
  supportsChoice
} from "./quiz-options.ts";
import type { QuizDirection, VocabularyItem } from "../types/vocabulary.ts";

// Regression over the real bundle: every question a student may have to type,
// in each language it is shown in and both directions, accepts its own right
// answers. The checker is strict on spelling; these are the answers that are
// right letter for letter.

interface TypedQuestion {
  where: string;
  item: VocabularyItem;
  answer: string;
  alt: string[] | undefined;
  // The list's cards and the direction asked, for the false-positive probe.
  listItems: VocabularyItem[];
  direction: QuizDirection;
}

const DIRECTIONS: QuizDirection[] = ["forward", "reverse"];

// As QuizRunner's altAnswersFor: translation alternatives, forward only, never
// on a gap-fill or restatement card.
const altFor = (item: VocabularyItem, direction: QuizDirection): string[] | undefined =>
  direction === "forward" && !isClozeItem(item) && !isRestatementItem(item)
    ? item.altAnswers
    : undefined;

const typedQuestions = (): TypedQuestion[] => {
  const questions: TypedQuestion[] = [];
  for (const locale of LOCALES) {
    for (const list of builtinListsFor(locale)) {
      if (!isListVisibleIn(list, locale)) continue;
      for (const direction of DIRECTIONS) {
        for (const item of list.items) {
          const cloze = isClozeItem(item);
          const restatement = isRestatementItem(item);
          // These are graded on `word` whatever the direction: asked once.
          if ((cloze || restatement || hasAuthoredOptions(item)) && direction === "reverse") continue;
          // Choice-only questions are never typed (QuizRunner getQuestionType).
          if (answerRequiresChoice(item, direction) && supportsChoice(item, list.items, direction)) {
            continue;
          }
          questions.push({
            where: `${locale} ${direction} ${item.id}`,
            item,
            answer: gradedAnswerFor(item, direction),
            alt: altFor(item, direction),
            listItems: list.items,
            direction
          });
        }
      }
    }
  }
  return questions;
};

const QUESTIONS = typedQuestions();

const refusals = (cases: Array<{ question: TypedQuestion; typed: string }>): string[] =>
  cases
    .filter(
      ({ question, typed }) =>
        checkAnswer(typed, question.answer, question.alt, { tags: question.item.tags }).verdict !==
        "correct"
    )
    .map(({ question, typed }) => `${question.where}: ${JSON.stringify(typed)} for ${JSON.stringify(question.answer)}`);

test("the bundle has typed questions in both languages", () => {
  assert.ok(QUESTIONS.length > 1000, String(QUESTIONS.length));
  assert.ok(QUESTIONS.some((question) => question.where.startsWith("he ")));
});

test("every accepted variant of a bundled question, typed as written, is correct", () => {
  const cases = QUESTIONS.flatMap((question) =>
    getAcceptedAnswers(question.answer, question.alt).map((typed) => ({ question, typed }))
  );
  assert.deepEqual(refusals(cases), []);
});

test("every synonym of a bundled question, typed in reverse order, is correct", () => {
  const cases = QUESTIONS.flatMap((question) => {
    const segments = synonymSegments(question.answer);
    return segments.length >= 2
      ? [{ question, typed: segments.map((segment) => segment.trim()).reverse().join(", ") }]
      : [];
  });
  assert.ok(cases.length > 100, String(cases.length));
  assert.deepEqual(refusals(cases), []);
});

// The leading words a card's tags allow (lib/answer-matching.ts leadWordsFor),
// as a student would type them: separate, or « l' » glued.
const NOUN_LEADS = ["le ", "la ", "les ", "un ", "une ", "des ", "the ", "a ", "an ", "l'"];
const leadsFor = (item: VocabularyItem): string[] => {
  const tags = (item.tags ?? []).map((tag) => tag.trim().toLocaleLowerCase());
  return [
    "",
    ...(tags.includes("nom") ? NOUN_LEADS : []),
    ...(tags.includes("verbe") ? ["to "] : [])
  ];
};

test("no bundled question accepts another card's answer of the same list", () => {
  const accepted: string[] = [];
  // A reverse question is often graded on the same `word` in both languages:
  // a check already made is not made twice.
  const done = new Set<string>();
  const others = new Map<string, Array<{ id: string; texts: Array<[string, string]> }>>();
  for (const question of QUESTIONS) {
    const key = `${question.where.split(" ")[0]} ${question.direction} ${question.item.id.replace(/-term-\d+$/, "")}`;
    let texts = others.get(key);
    if (!texts) {
      texts = question.listItems.map((other) => {
        const answer = gradedAnswerFor(other, question.direction);
        const texts = new Set([answer, ...getAcceptedAnswers(answer, altFor(other, question.direction))]);
        return { id: other.id, texts: [...texts].map((text): [string, string] => [text, foldAnswer(text)]) };
      });
      others.set(key, texts);
    }
    const own = new Set(getAcceptedAnswers(question.answer, question.alt).map(foldAnswer));
    const options = { tags: question.item.tags };
    const leads = leadsFor(question.item);
    const signature = `${question.answer}\u0000${(question.alt ?? []).join("\u0001")}\u0000${leads.length}\u0000`;
    for (const other of texts) {
      if (other.id === question.item.id) continue;
      for (const [text, folded] of other.texts) {
        // The same text is an accepted answer of this card too.
        if (own.has(folded)) continue;
        for (const lead of leads) {
          const typed = lead + text;
          const seen = signature + typed;
          if (done.has(seen)) continue;
          done.add(seen);
          if (checkAnswer(typed, question.answer, question.alt, options).verdict === "correct") {
            accepted.push(`${question.where} accepts ${JSON.stringify(typed)} (${other.id}) for ${JSON.stringify(question.answer)}`);
          }
        }
      }
    }
  }
  assert.deepEqual(accepted, []);
});
