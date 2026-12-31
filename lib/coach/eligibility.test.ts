import test from "node:test";
import assert from "node:assert/strict";
import { coachDecision, noteDiscusses, type CoachInput } from "./eligibility.ts";
import { builtinListsFor, isListVisibleIn } from "../builtin-vocabulary.ts";
import { withoutRetiredItems } from "../builtin-catalogue.ts";
import { authoredDistractors, gradedAnswerFor, isClozeItem } from "../quiz-options.ts";
import { hasFigure, hasTAccount } from "../rich-text.ts";
import type { VocabularyItem } from "@/types/vocabulary";

const card = (id: string, word: string, translation: string, more: Partial<VocabularyItem> = {}) =>
  ({ id, word, translation, ...more }) as VocabularyItem;
const words = [
  card("1", "currently", "actuellement", { note: "héb. : כעת" }),
  card("2", "previously", "auparavant, précédemment"),
  card("3", "eventually", "finalement"),
  card("4", "rarely", "rarement"),
  card("5", "even if", "même si", { note: "hypothèse ; ≠ even though (fait réel)" }),
  card("6", "even though", "alors même que")
];
const ask = (item: VocabularyItem, userAnswer: string, more: Partial<CoachInput> & { typed?: boolean; dontKnow?: true } = {}) => {
  const { typed = false, dontKnow, ...input } = more;
  const direction = input.direction ?? "forward";
  const correctAnswer = gradedAnswerFor(item, direction);
  return coachDecision({
    item,
    list: { items: words },
    direction,
    mode: "choice",
    locale: "fr",
    ...input,
    attempt: {
      prompt: correctAnswer === item.word ? item.translation : item.word,
      correctAnswer,
      userAnswer,
      questionType: typed ? "written" : "choice",
      isCorrect: false,
      dontKnow
    }
  });
};

test("a word chosen among the list's is explained by its own card, both ways", () => {
  const forward = ask(words[0], "auparavant, précédemment");
  assert.deepEqual(forward.kind === "meaning" && forward.meanings, [
    { cardId: "2", term: "previously", meaning: "auparavant, précédemment" }
  ]);
  const back = ask(words[0], "eventually", { direction: "reverse" });
  assert.deepEqual(back.kind === "meaning" && back.meanings, [
    { cardId: "3", term: "eventually", meaning: "finalement" }
  ]);
  // The coach stays within reach: these are most of the mistakes in vocabulary.
  assert.equal(forward.kind === "meaning" && forward.ask?.kind, "ai");
});

test("another word of the list, typed, is explained the same way, one synonym being enough", () => {
  const decision = ask(words[0], "précédemment", { typed: true });
  assert.equal(decision.kind, "meaning");
  const near = [card("a", "אם", "si"), card("b", "עם", "avec")];
  assert.equal(ask(near[0], "עם", { typed: true, direction: "reverse", list: { items: near } }).kind, "meaning");
});

test("a word two cards share shows both, a word more cards share shows none", () => {
  const twins = [words[0], card("b", "bond", "lien"), card("c", "link", "lien"), card("d", "tie", "lien")];
  const three = ask(words[0], "lien", { list: { items: twins.slice(0, 3) } });
  assert.deepEqual(three.kind === "meaning" && three.meanings.map(({ term }) => term), ["bond", "link"]);
  assert.equal(ask(words[0], "lien", { list: { items: twins } }).kind, "ai");
});

test("never in an exam, after « Je ne sais pas », or on a right answer", () => {
  assert.deepEqual(ask(words[0], "finalement", { mode: "exam" }), { kind: "none", reason: "exam" });
  assert.deepEqual(ask(words[0], "", { dontKnow: true }), { kind: "none", reason: "dont-know" });
});

test("a typing slip has no button, a wrong word has one", () => {
  for (const slip of ["actuelement", "actuellemnt", "actuell ement"]) {
    assert.deepEqual(ask(words[0], slip, { typed: true }), { kind: "none", reason: "typo" }, slip);
  }
  const wrong = ask(words[0], "récemment", { typed: true });
  assert.ok(wrong.kind === "ai" && wrong.typed);
  assert.deepEqual(Object.keys(wrong.request).toSorted(), ["answer", "correct", "language", "note", "question"]);
});

test("nothing to compare, private or too long: no button", () => {
  assert.deepEqual(ask(words[0], "??", { typed: true }), { kind: "none", reason: "nothing-to-compare" });
  assert.deepEqual(ask(words[0], "Currently", { typed: true }), { kind: "none", reason: "nothing-to-compare" });
  assert.deepEqual(ask(words[0], "054-123-4567", { typed: true }), { kind: "none", reason: "private" });
  assert.deepEqual(ask(words[0], "un mot ".repeat(80), { typed: true }), { kind: "none", reason: "too-long" });
});

test("a drawing or a T-account cannot be explained", () => {
  const drawing = card("g", "[[fig:cloche]]", "Quelle courbe ?", { distractors: ["[[fig:uniforme]]", "[[fig:bimodale-u]]", "[[fig:multimodale]]"] });
  assert.deepEqual(ask(drawing, "[[fig:uniforme]]"), { kind: "none", reason: "drawing" });
  assert.deepEqual(ask(drawing, "[[T:קופה|1|2|1 (חובה)]]"), { kind: "none", reason: "drawing" });
});

test("no button when the note already talks about the answer given", () => {
  assert.deepEqual(ask(words[4], "even though", { direction: "reverse" }), { kind: "none", reason: "note" });
  const note = "$3^2 \\cdot 4 = 36$ · 12 oublie le carré · le centile, c'est 1 % · 0,001 est la fraction · on divise par 5 points";
  assert.equal(noteDiscusses(note, "12", "q", "36"), true);
  assert.equal(noteDiscusses(note, "1 %", "q", "36"), true);
  assert.equal(noteDiscusses(note, "0,001", "q", "36"), true);
  assert.equal(noteDiscusses(note, "0", "q", "36"), false, "0 is not 0,001");
  assert.equal(noteDiscusses(note, "5", "q", "36"), false, "a number of the calculation");
  assert.equal(noteDiscusses(note, "4", "q", "36"), false, "inside a formula");
  assert.equal(noteDiscusses("on répond « sur » : לענות על", "לענות", "הילדים ____ (לענות)", "עונים"), false);
  assert.equal(noteDiscusses("la somme $a + b$ oublie le carré", "$a + b$", "q", "$ab$"), true);
  assert.equal(noteDiscusses(undefined, "12", "q", "36"), false);
});

test("the whole bundle, every hand-written trap: a decision, never a drawing sent, never a question shown as a meaning", () => {
  const kinds = new Set<string>();
  for (const locale of ["fr", "he"] as const) {
    for (const list of builtinListsFor(locale).filter((each) => isListVisibleIn(each, locale)).map(withoutRetiredItems)) {
      for (const item of list.items) {
        for (const trap of authoredDistractors(item)) {
          const decision = ask(item, trap, { list, locale });
          kinds.add(decision.kind);
          if (hasFigure(trap) || hasTAccount(trap)) assert.equal(decision.kind, "none", item.id);
          if (decision.kind === "none") {
            assert.ok(["note", "drawing"].includes(decision.reason), `${item.id} ${decision.reason}`);
          }
          if (decision.kind === "ai") assert.ok(!JSON.stringify(decision.request).includes("[["), item.id);
          if (decision.kind === "meaning") {
            for (const { term, meaning } of decision.meanings) {
              assert.ok(!isClozeItem({ translation: `${term} ${meaning}` }) && !/[?]/.test(term), item.id);
            }
          }
        }
      }
    }
  }
  assert.deepEqual([...kinds].toSorted(), ["ai", "meaning", "none"]);
});
