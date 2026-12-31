import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAttemptsToItems, resetItemsProgress } from "../vocabulary-storage.ts";
import { builtinListsFor } from "../builtin-vocabulary.ts";
import { MAX_CARDS_LENGTH } from "./model.ts";
import {
  decodeCards,
  encodeCards,
  newestChange,
  progressCounts,
  type ProgressCard
} from "./card-codec.ts";

const LIST = "perso-micro-fpp";

const card = (overrides: Partial<ProgressCard> = {}): ProgressCard => ({
  id: `${LIST}-term-001`,
  attempts: 3,
  correctCount: 2,
  wrongCount: 1,
  correctStreak: 2,
  wrongStreak: 0,
  box: 2,
  updatedAt: "2026-12-31T10:00:00.123Z",
  dueAt: "2027-01-08T10:00:00.123Z",
  lastTestedAt: "2026-12-31T10:00:00.123Z",
  lastWrongAt: "2026-12-29T08:12:01.007Z",
  stability: 7.948372615243817,
  difficulty: 5.282434422319005,
  ...overrides
});

const pick = (item: ProgressCard): ProgressCard => {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(card()) as (keyof ProgressCard)[]) {
    if (item[key] !== undefined) {
      out[key] = item[key];
    }
  }
  return out as unknown as ProgressCard;
};

test("round trip is exact, optional fields stay absent", () => {
  const fresh = card({ id: `${LIST}-term-002`, attempts: 0, correctCount: 0, wrongCount: 0, correctStreak: 0, box: 0 });
  delete fresh.lastTestedAt;
  delete fresh.lastWrongAt;
  delete fresh.stability;
  delete fresh.difficulty;
  const cards = [card(), fresh];
  const back = decodeCards(LIST, encodeCards(LIST, cards));
  assert.deepEqual(back, cards);
  assert.equal("stability" in back![1], false);
});

test("odd ids survive: separators, a leading tilde, Hebrew, another list's card", () => {
  const cards = ["a,b;c|d", "~001", "~", "שלום", "other-term-001", "x%2C"].map((id) => card({ id }));
  const back = decodeCards(LIST, encodeCards(LIST, cards));
  assert.deepEqual(new Set(back!.map((item) => item.id)), new Set(cards.map((item) => item.id)));
});

test("dates before, at, whole days after and an odd time after updatedAt", () => {
  for (const dueAt of [
    "2026-12-01T00:00:00.000Z",
    "2026-12-31T10:00:00.123Z",
    "2027-04-30T10:00:00.123Z",
    "2027-01-01T03:04:05.006Z",
    "1969-01-01T00:00:00.000Z"
  ]) {
    assert.equal(decodeCards(LIST, encodeCards(LIST, [card({ dueAt })]))![0].dueAt, dueAt);
  }
});

test("the string does not depend on the order, and never carries the status", () => {
  const a = card();
  const b = { ...card({ id: `${LIST}-term-002` }), status: "mastered" };
  assert.equal(encodeCards(LIST, [a, b]), encodeCards(LIST, [b, a]));
  assert.ok(!encodeCards(LIST, [a, b]).includes("mastered"));
});

test("every bundled list round-trips after real answers and after a reset", () => {
  for (const list of builtinListsFor("fr")) {
    let items = list.items;
    for (let round = 0; round < 4; round += 1) {
      items = applyAttemptsToItems(
        items,
        items.map((item, index) => ({
          itemId: item.id,
          questionType: "written" as const,
          prompt: "",
          correctAnswer: "",
          userAnswer: "",
          isCorrect: (index + round) % 3 !== 0,
          ...((index + round) % 6 === 0 ? { dontKnow: true as const } : {})
        })),
        new Date(Date.UTC(2026, 11, 1 + round * 3, 9, 12, 31, 417)).toISOString()
      );
    }
    for (const state of [items, resetItemsProgress(items)]) {
      const text = encodeCards(list.id, state);
      assert.deepEqual(decodeCards(list.id, text), state.map(pick));
      assert.ok(text.length < MAX_CARDS_LENGTH);
    }
  }
});

test("size of a list of 60 cards", () => {
  const cards = Array.from({ length: 60 }, (_, index) =>
    card({
      id: `${LIST}-term-${String(index + 1).padStart(3, "0")}`,
      stability: 7.9 + index / 7,
      difficulty: 5 + index / 13,
      lastWrongAt: new Date(Date.UTC(2026, 10, 1, 7, index, 13, 7)).toISOString()
    })
  );
  const compact = encodeCards(LIST, cards).length;
  const json = JSON.stringify(cards).length;
  console.log(`60 cards: ${compact} characters (JSON: ${json})`);
  assert.ok(compact < 6_000, String(compact));
});

test("damaged input never throws; damaged cards are dropped, the others kept", () => {
  const good = encodeCards(LIST, [card()]);
  const body = good.slice(2);
  const broken = [
    "", "x", ",,,,,,,,,,,,", body.replace(/^~001/, "%E0%A4%A"), `${body},1`,
    body.replace(/,3,/, ",-3,"), body.replace(/,3,2,1,2,0,2,/, ",3,2,1,2,0,9,"),
    body.replace(/7\.948372615243817/, "NaN"), body.replace(/7\.948372615243817/, "1e308"),
    body.replace(/,5\.282434422319005/, ","), body.replace(/5\.282434422319005/, "11"),
    body.replace(/\+8/, "+zzzzzzzzzz"), body.replace(/\+8/, "")
  ];
  for (const part of broken) {
    assert.deepEqual(decodeCards(LIST, `1|${part}`), [], part);
    assert.equal(decodeCards(LIST, `1|${part};${body.replace("~001", "~002")}`)?.length, 1, part);
  }
});

test("an unknown format is null, not « no cards »", () => {
  for (const value of ["2|abc", "abc", null, undefined, 12, {}, []]) {
    assert.equal(decodeCards(LIST, value), null);
  }
  assert.deepEqual(decodeCards(LIST, ""), []);
  assert.equal(encodeCards(LIST, []), "");
});

test("a card without a readable date is left out rather than throwing", () => {
  assert.equal(encodeCards(LIST, [card({ updatedAt: "banana" })]), "");
});

test("newest change and the two counts", () => {
  assert.equal(newestChange([]), 0);
  assert.equal(newestChange([card(), card({ updatedAt: "2027-01-01T00:00:00.000Z" })]), Date.UTC(2027, 0, 1));
  assert.deepEqual(
    progressCounts([card(), card({ wrongStreak: 1 }), card({ attempts: 0, wrongStreak: 0 })]),
    { known: 1, missed: 1 }
  );
});
