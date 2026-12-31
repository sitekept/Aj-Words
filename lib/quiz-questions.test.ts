import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildQuestions,
  hydrateQuestions,
  retryQuestion,
  serializeQuestions,
  type BuiltQuestion,
  type SourceOf
} from "./quiz-questions.ts";
import { builtinListsFor } from "./builtin-vocabulary.ts";
import { buildDailySession, type DailyState } from "./daily-session.ts";
import { insertRetry } from "./quiz-retry.ts";
import { subjectOf } from "./study-subject.ts";
import type { QuizDirection, QuizSessionState, VocabularyItem, WordList } from "@/types/vocabulary";

const FAR = "2099-01-01T00:00:00.000Z";
const PAST = "2020-01-01T00:00:00.000Z";

const card = (id: string, word: string, translation: string, extra: Partial<VocabularyItem> = {}) =>
  ({
    id,
    word,
    translation,
    status: "new",
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    correctStreak: 0,
    wrongStreak: 0,
    box: 0,
    dueAt: PAST,
    ...extra
  }) as VocabularyItem;

const listOf = (id: string, items: VocabularyItem[], extra: Partial<WordList> = {}): WordList =>
  ({ id, title: id, items, testHistory: [], createdAt: PAST, updatedAt: PAST, ...extra }) as WordList;

const words = (list: string, count: number) =>
  Array.from({ length: count }, (_, n) => card(`${list}-${n}`, `${list} mot ${n}`, `${list} sens ${n}`));

const english = listOf("en", words("en", 6));
const hebrew = listOf("he", words("he", 6));
const small = listOf("small", words("small", 2));
const LISTS = [english, hebrew, small];

/** The virtual list of a session, and where each of its cards comes from. */
const session = (ids: string[], directions: Record<string, QuizDirection> = {}) => {
  const items = ids.map((id) => LISTS.flatMap((list) => list.items).find((item) => item.id === id)!);
  const sourceOf: SourceOf = (itemId) => {
    const list = LISTS.find(({ items: own }) => own.some((item) => item.id === itemId));
    return list && { list, direction: directions[list.id] ?? "forward" };
  };
  return { list: listOf("daily:2026-12-31:1", items), sourceOf };
};

const saved = (list: WordList, questions: BuiltQuestion[], extra: Partial<QuizSessionState> = {}) =>
  JSON.parse(
    JSON.stringify({
      attempts: [],
      direction: "forward",
      feedback: null,
      index: 0,
      listId: list.id,
      mode: "mixed",
      questions: serializeQuestions(questions),
      selectedAnswer: "",
      typedAnswer: "",
      updatedAt: PAST,
      ...extra
    })
  ) as QuizSessionState;

const IDS = ["he-3", "en-0", "he-1", "en-5", "en-2", "he-0"];

test("with sources, every card is asked, in the order given, whatever its due date", () => {
  const { list, sourceOf } = session(IDS);
  list.items = list.items.map((item, n) =>
    n % 2 ? { ...item, dueAt: FAR, attempts: 3, status: "mastered" as const } : item
  );
  for (const mode of ["mixed", "choice", "written", "full-review", "test"] as const) {
    for (let run = 0; run < 5; run += 1) {
      assert.deepEqual(
        buildQuestions({ list, mode, direction: "forward", sourceOf }).map(({ item }) => item.id),
        IDS,
        mode
      );
    }
  }
});

test("wrong options come from the card's own list only", () => {
  const { list, sourceOf } = session(IDS);
  for (const { item, options } of buildQuestions({ list, mode: "choice", direction: "forward", sourceOf })) {
    const prefix = item.id.split("-")[0];
    assert.equal(options?.length, 4);
    assert.ok(options?.every((option) => option.startsWith(`${prefix} `)), options?.join(" | "));
  }
});

test("whether a card can be a choice is decided by its own list", () => {
  // Alone of its list in the session, six cards behind it: four options.
  const alone = session(["en-0"]);
  assert.equal(
    buildQuestions({ list: alone.list, mode: "choice", direction: "forward", sourceOf: alone.sourceOf })[0].type,
    "choice"
  );
  // A list of two among plenty of other cards: typed.
  const few = session(["small-0", "en-0", "en-1", "en-2", "en-3"]);
  assert.equal(
    buildQuestions({ list: few.list, mode: "choice", direction: "forward", sourceOf: few.sourceOf })[0].type,
    "written"
  );
});

test("each card is asked in the direction chosen for its own list", () => {
  const { list, sourceOf } = session(["en-0", "he-0"], { he: "reverse" });
  const [first, second] = buildQuestions({ list, mode: "choice", direction: "forward", sourceOf });
  assert.deepEqual([first.prompt, first.answer, first.direction], ["en mot 0", "en sens 0", "forward"]);
  assert.deepEqual([second.prompt, second.answer, second.direction], ["he sens 0", "he mot 0", "reverse"]);
  assert.ok(second.options?.every((option) => option.startsWith("he mot")));
});

test("a card whose list is unknown is read from the virtual list", () => {
  const { list } = session(IDS);
  const questions = buildQuestions({ list, mode: "mixed", direction: "reverse", sourceOf: () => undefined });
  assert.deepEqual(questions.map(({ item }) => item.id), IDS);
  assert.ok(questions.every(({ direction }) => direction === "reverse"));
});

test("a session resumes as it was saved, options and directions included", () => {
  const { list, sourceOf } = session(IDS, { he: "reverse" });
  const questions = buildQuestions({ list, mode: "mixed", direction: "forward", sourceOf });
  assert.deepEqual(hydrateQuestions({ list, session: saved(list, questions), sourceOf }), questions);
});

test("a direction changed meanwhile leaves the questions already shown as they were", () => {
  const before = session(IDS, { he: "reverse" });
  const after = session(IDS);
  const questions = buildQuestions({
    list: before.list,
    mode: "mixed",
    direction: "forward",
    sourceOf: before.sourceOf
  });
  const typed = questions.find(({ item, type }) => item.id.startsWith("he") && type === "written");
  const picked = questions.find(({ item, type }) => item.id.startsWith("he") && type === "choice");
  assert.ok(typed && picked);
  const attempt = {
    itemId: typed.item.id,
    questionType: "written" as const,
    prompt: typed.prompt,
    correctAnswer: typed.answer,
    userAnswer: "x",
    isCorrect: false
  };
  const back = hydrateQuestions({
    list: after.list,
    session: saved(after.list, questions, { attempts: [attempt] }),
    sourceOf: after.sourceOf
  });
  // Its answer tells the first, its options the second.
  assert.deepEqual(back.find(({ item }) => item.id === typed.item.id), typed);
  assert.deepEqual(back.find(({ item }) => item.id === picked.item.id), picked);
});

test("options that no longer fit are drawn again from the card's own list", () => {
  const { list, sourceOf } = session(["en-0", "he-0"]);
  const rich = { ...english.items[0], translation: "$x^2$" };
  const formulas = listOf("en", [rich, ...["$x$", "$y$", "$z$", "$t$"].map((f, n) => card(`f${n}`, `f${n}`, f))]);
  const [question] = hydrateQuestions({
    list: { ...list, items: [rich, hebrew.items[0]] },
    session: saved(list, [
      { item: rich, type: "written", prompt: "", answer: "", isCloze: false, isRestatement: false, direction: "forward" }
    ]),
    sourceOf: (id) => (id === "en-0" ? { list: formulas, direction: "forward" } : sourceOf(id))
  });
  assert.equal(question.type, "choice");
  assert.equal(question.options?.length, 4);
});

test("a missed card comes back three questions later, with options of its own list", () => {
  const { list, sourceOf } = session(IDS, { he: "reverse" });
  const questions = buildQuestions({ list, mode: "choice", direction: "forward", sourceOf });
  const retry = retryQuestion(questions[0], list, sourceOf);
  assert.equal(retry.retry, true);
  assert.equal(retry.answer, questions[0].answer);
  assert.ok(retry.options?.includes(retry.answer));
  assert.ok(retry.options?.every((option) => option.startsWith("he mot")));
  const queue = insertRetry(questions, 0, retry);
  assert.deepEqual(queue.map(({ item }) => item.id), [...IDS.slice(0, 4), "he-3", ...IDS.slice(4)]);
  // And it survives a reload.
  assert.deepEqual(hydrateQuestions({ list, session: saved(list, queue), sourceOf }), queue);
});

test("without sources, the direction is the session's and nothing new is stored", () => {
  const questions = buildQuestions({ list: english, mode: "mixed", direction: "reverse" });
  assert.ok(questions.every(({ direction, prompt }) => direction === "reverse" && prompt.startsWith("en sens")));
  for (const stored of serializeQuestions(questions)) {
    assert.deepEqual(Object.keys(stored).sort(), ["itemId", "options", "type"]);
  }
  assert.deepEqual(
    hydrateQuestions({ list: english, session: saved(english, questions, { direction: "reverse" }) }),
    questions
  );
});

test("sources never touch the exam mode", () => {
  const exam = listOf("en", english.items, { exam: "yael" });
  const { sourceOf } = session(["en-0"], { en: "reverse" });
  const questions = buildQuestions({ list: exam, mode: "exam", direction: "forward", sourceOf });
  assert.equal(questions.length, 6);
  assert.ok(questions.every(({ direction }) => direction === "forward"));
});

test("a real session over the course lists, in both languages", () => {
  for (const locale of ["fr", "he"] as const) {
    // One list of every family that is there (micro, accounting, oulpan…).
    const all = builtinListsFor(locale).map((list) => ({
      ...list,
      items: list.items.filter((item) => !item.retired)
    }));
    const lists = [...new Map(all.filter(({ items }) => items.length).map((list) => [
      list.id.split("-").slice(0, 2).join("-"), list
    ])).values()];
    assert.ok(lists.length >= 5, locale);
    const items = lists.flatMap((list) => [list.items[0], list.items[list.items.length - 1]]);
    const owner = (itemId: string) => all.find((list) => list.items.some((item) => item.id === itemId));
    const list = listOf("daily:2026-12-31:1", items);
    const sourceOf: SourceOf = (itemId) => {
      const own = owner(itemId);
      return own && { list: own, direction: "forward" };
    };
    const questions = buildQuestions({ list, mode: "mixed", direction: "forward", sourceOf });
    assert.deepEqual(questions.map(({ item }) => item.id), items.map(({ id }) => id));
    for (const { item, type, options, answer } of questions) {
      if (type === "choice") {
        assert.equal(options?.length, 4, item.id);
        assert.ok(options?.includes(answer), item.id);
      }
      if (owner(item.id)?.termFirst) {
        assert.equal(type, "choice", item.id);
        assert.equal(answer, item.word);
      }
    }
    assert.deepEqual(hydrateQuestions({ list, session: saved(list, questions), sourceOf }), questions);
  }
});

test("the list of lib/daily-session.ts is played as it was arranged", () => {
  const lists = builtinListsFor("fr").filter(({ course }) => course === "Micro-économie");
  const picks = lists.flatMap((list) =>
    list.items.filter((item) => !item.retired).slice(0, 2).map((item) => ({ list, item }))
  );
  const state: DailyState = {
    day: "2026-12-31",
    serial: 1,
    subject: subjectOf(lists[0]),
    startedAt: "2026-12-31T08:00:00.000Z",
    newBefore: 0,
    finished: false,
    dayDone: false,
    cards: picks.reverse().map(({ list, item }) => ({ listId: list.id, cardId: item.id, kind: "new" }))
  } as DailyState;
  const daily = buildDailySession(state, lists);
  if (!daily) {
    return assert.fail("no session: check the subject's id");
  }
  const sourceOf: SourceOf = (itemId) => {
    const own = lists.find(({ id }) => id === daily.sourceListIds.get(itemId));
    return own && { list: own, direction: "forward" };
  };
  assert.deepEqual(
    buildQuestions({ list: daily.list, mode: "mixed", direction: "forward", sourceOf }).map(({ item }) => item.id),
    state.cards.map(({ cardId }) => cardId)
  );
});
