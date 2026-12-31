import test from "node:test";
import assert from "node:assert/strict";
import {
  createDeletionMark,
  HISTORY_LIMIT,
  isDeletionMark,
  latestDate,
  mergeCards,
  mergeStoredEntries,
  nextStamp,
  type ProgressCard,
  type StoredEntry
} from "./progress-merge.ts";

const isBundled = (id: string) => id.startsWith("b-");
const merge = (a: unknown, b: unknown) => mergeStoredEntries(a, b, isBundled);
/** What would be stored: undefined keys dropped, key order kept out of it. */
const data = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();

const card = (id: string, minute: number, attempts = 1, extra = {}) => ({
  id,
  status: "learning",
  attempts,
  correctCount: attempts,
  wrongCount: 0,
  correctStreak: attempts,
  wrongStreak: 0,
  box: attempts,
  dueAt: at(minute + 1),
  updatedAt: at(minute),
  ...extra
});
const run = (id: string, minute: number, extra = {}) => ({
  id,
  mode: "test",
  attempts: [],
  createdAt: at(minute),
  ...extra
});
const overlay = (id: string, items: unknown[], minute: number, extra = {}): StoredEntry => ({
  id,
  title: "Titre",
  language: "Français",
  items,
  testHistory: [],
  createdAt: at(0),
  updatedAt: at(minute),
  ...extra
});

// --- Random cases ---------------------------------------------------------

/** Deterministic (mulberry32): a failure can be replayed from its seed. */
const randomFrom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * A stored content out of a deliberately tiny world — four dates, few ids — so
 * that ties, and different contents under the same date, are the common case.
 */
const randomEntries = (random: () => number): unknown[] => {
  const int = (max: number) => Math.floor(random() * max);
  const chance = (p: number) => random() < p;
  const date = () => (chance(0.05) ? ["", "banane", undefined][int(3)] : at(int(4)));
  const some = <T>(max: number, make: (index: number) => T) =>
    Array.from({ length: int(max + 1) }, () => make(int(max)));

  const randomCard = (index: number) => ({
    id: `c${index}`,
    ...(chance(0.8) ? { status: "learning" } : {}),
    attempts: int(3),
    correctCount: int(3),
    wrongStreak: int(2),
    ...(chance(0.9) ? { box: int(3) } : {}),
    dueAt: date(),
    ...(chance(0.5) ? { stability: int(2) + 1.5, difficulty: 5 } : { stability: undefined }),
    updatedAt: date()
  });
  const randomRun = (index: number) => ({
    id: `h${index}`,
    createdAt: date(),
    attempts: some(2, (n) => ({ itemId: `c${n}`, isCorrect: chance(0.5) }))
  });

  return some(6, (index) => {
    if (chance(0.05)) return [null, 3, "x", {}, { id: 4 }][int(5)];
    const id = `${index % 2 ? "b" : "l"}-${index}`;
    if (chance(0.2)) return createDeletionMark(id, at(int(4)));
    return {
      id,
      title: ["Un", "Deux", "אחת"][int(3)],
      items: chance(0.05) ? "?" : some(4, randomCard),
      testHistory: some(chance(0.1) ? 60 : 4, randomRun),
      createdAt: at(int(3)),
      updatedAt: date(),
      ...(chance(0.3) ? { resetAt: date() } : {})
    };
  });
};

test("on 1 500 random cases the merge does not depend on order, side or repetition", () => {
  for (let seed = 1; seed <= 1_500; seed += 1) {
    const random = randomFrom(seed);
    const [a, b, c] = [randomEntries(random), randomEntries(random), randomEntries(random)];
    const label = `seed ${seed}`;

    const ab = merge(a, b).entries;
    assert.deepEqual(data(ab), data(merge(b, a).entries), `${label}: a+b = b+a`);
    // Merging again brings nothing, from either side, through storage or not.
    for (const again of [merge(ab, a), merge(ab, b), merge(data(ab), ab), merge(ab, data(ab))]) {
      assert.equal(again.changedIds.size, 0, `${label}: nothing new`);
      assert.deepEqual(data(again.entries), data(ab), `${label}: same data`);
    }
    assert.deepEqual(data(merge(a, ab).entries), data(ab), `${label}: a+(a+b)`);
    assert.deepEqual(
      data(merge(ab, c).entries),
      data(merge(a, merge(b, c).entries).entries),
      `${label}: (a+b)+c = a+(b+c)`
    );
  }
});

test("`changedIds` is empty exactly when the first side already held everything", () => {
  // It decides whether a tab writes. Missing a change loses an answer; seeing
  // one that is not there makes two tabs write in turns.
  const progressOnly = (entries: unknown) =>
    (data(entries) as StoredEntry[]).map((entry) => {
      if (!isBundled(entry.id)) return entry;
      const { items, testHistory, resetAt, updatedAt } = entry;
      return {
        id: entry.id,
        testHistory,
        resetAt,
        updatedAt: latestDate(updatedAt) ?? null,
        items: (items as Array<Record<string, unknown>>).map((item) => ({
          ...item,
          status: null,
          box: item.box ?? 0,
          dueAt: latestDate(item.dueAt) ?? null,
          updatedAt: latestDate(item.updatedAt) ?? null
        }))
      };
    });
  let unchanged = 0;
  for (let seed = 1; seed <= 1_500; seed += 1) {
    const random = randomFrom(seed * 7919);
    const a = merge(randomEntries(random), []).entries;
    const b = random() < 0.3 ? a.slice(0, 2) : randomEntries(random);
    const { entries, changedIds } = merge(a, b);
    let same = true;
    try {
      assert.deepEqual(progressOnly(entries), progressOnly(a));
    } catch {
      same = false;
    }
    unchanged += Number(same);
    // `resetAt` is only compared as a date, an unreadable one being none.
    if (!same || changedIds.size) {
      assert.equal(changedIds.size > 0, !same, `seed ${seed}`);
    }
  }
  assert.ok(unchanged > 150, `${unchanged} unchanged cases were met`);
});

// --- The rules, one by one ------------------------------------------------

test("two tabs that studied different cards both keep their work", () => {
  const a = [overlay("b-1", [card("c1", 1), card("c2", 2)], 2)];
  const b = [overlay("b-1", [card("c3", 3)], 3), overlay("b-2", [card("c1", 1)], 1)];
  const { entries, changedIds } = merge(a, b);
  assert.deepEqual(
    entries.map((entry) => [entry.id, (entry.items as unknown[]).length]),
    [["b-1", 3], ["b-2", 1]]
  );
  assert.deepEqual([...changedIds], ["b-1", "b-2"]);
});

test("the most recent state of a card wins whole, even with fewer answers", () => {
  const older = overlay("b-1", [card("c1", 1, 5)], 1);
  const undone = overlay("b-1", [card("c1", 2, 0, { box: 0 })], 2);
  for (const { entries } of [merge([older], [undone]), merge([undone], [older])]) {
    assert.deepEqual(data(entries[0].items), data(undone.items));
  }
});

test("a French and a Hebrew tab with the same progress have nothing to tell each other", () => {
  const french = overlay("b-1", [card("c1", 1)], 1);
  const hebrew = { ...french, title: "כותרת", language: "עברית" };
  assert.equal(merge([french], [hebrew]).changedIds.size, 0);
  assert.equal(merge([hebrew], [french]).changedIds.size, 0);
});

test("the same progress written differently: one choice for both sides, and nothing new", () => {
  // A card received from the sync has no `status`.
  const { status, ...bare } = card("c1", 1);
  const [stored, received] = [[overlay("b-1", [{ status, ...bare }], 1)], [overlay("b-1", [bare], 1)]];
  assert.deepEqual(data(merge(stored, received).entries), data(merge(received, stored).entries));
  assert.equal(merge(stored, received).changedIds.size, 0);
  assert.equal(merge(received, stored).changedIds.size, 0);
});

test("a reset date alone is something new", () => {
  const list = overlay("b-1", [], 5);
  const reset = { ...list, resetAt: at(4) };
  assert.deepEqual([...merge([list], [reset]).changedIds], ["b-1"]);
  assert.equal(merge([reset], [list]).changedIds.size, 0);
  assert.equal(merge([reset], [list]).entries[0].resetAt, at(4));
});

test("the history is joined by id, newest first, and limited", () => {
  const mine = Array.from({ length: 20 }, (_, index) => run(`m${index}`, 2 * index));
  const theirs = Array.from({ length: 20 }, (_, index) => run(`t${index}`, 2 * index + 1));
  const shared = run("shared", 100);
  const { entries } = merge(
    [overlay("b-1", [], 1, { testHistory: [shared, ...mine] })],
    [overlay("b-1", [], 1, { testHistory: [shared, ...theirs] })]
  );
  const history = entries[0].testHistory as Array<{ id: string }>;
  assert.equal(history.length, HISTORY_LIMIT);
  assert.deepEqual(history.slice(0, 3).map((entry) => entry.id), ["shared", "t19", "m19"]);
  assert.equal(new Set(history.map((entry) => entry.id)).size, HISTORY_LIMIT);
});

test("a reset is not undone by the other side, history included", () => {
  const before = overlay("b-1", [card("c1", 5, 4)], 5, { testHistory: [run("old", 5)] });
  const reset = overlay("b-1", [card("c1", 6, 0, { box: 0 })], 6, { resetAt: at(6) });
  for (const { entries } of [merge([before], [reset]), merge([reset], [before])]) {
    assert.equal((entries[0].items as ProgressCard[])[0].attempts, 0);
    assert.deepEqual(entries[0].testHistory, []);
    assert.equal(entries[0].resetAt, at(6));
  }
  // A run finished after the reset stays, on whichever side it was.
  const after = { ...before, testHistory: [run("new", 7), run("old", 5)], updatedAt: at(7) };
  assert.deepEqual(
    (merge([reset], [after]).entries[0].testHistory as Array<{ id: string }>).map(({ id }) => id),
    ["new"]
  );
});

test("a local list: the most recent one whole, or its deletion", () => {
  const old = overlay("l-1", [card("c1", 9, 9), card("c2", 1)], 1);
  const recent = overlay("l-1", [card("c1", 2)], 2, { title: "Renommée" });
  assert.deepEqual(data(merge([old], [recent]).entries), data([recent]));
  assert.deepEqual(data(merge([recent], [old]).entries), data([recent]));

  const mark = createDeletionMark("l-1", at(3));
  for (const { entries } of [merge([mark], [recent]), merge([recent], [mark])]) {
    assert.deepEqual(entries, [mark]);
  }
  // Changed (or imported) after the deletion: it is back.
  const later = { ...recent, updatedAt: at(4) };
  assert.deepEqual(data(merge([mark], [later]).entries), data([later]));
  assert.equal(isDeletionMark(mark), true);
  // A bundled list has no deletion.
  assert.deepEqual(merge([createDeletionMark("b-1", at(9))], []).entries, []);
});

test("mergeCards joins two decoded lists of cards", () => {
  const a = [card("c1", 1), card("c2", 5)] as ProgressCard[];
  const b = [card("c1", 2, 3), card("c2", 4), card("c3", 1)] as ProgressCard[];
  const merged = mergeCards(a, b);
  assert.deepEqual(merged, [b[0], a[1], b[2]]);
  assert.deepEqual(mergeCards(b, a), merged);
});

test("nextStamp always moves forward", () => {
  assert.equal(nextStamp(undefined, at(1)), at(1));
  assert.equal(nextStamp("banane", at(1)), at(1));
  assert.equal(nextStamp(at(0), at(1)), at(1));
  // Same instant, or a clock set back: one millisecond after the last change.
  assert.equal(nextStamp(at(1), at(1)), "2026-12-01T10:01:00.001Z");
  assert.equal(nextStamp(at(5), at(1)), "2026-12-01T10:05:00.001Z");
  // The last instant a Date can hold does not throw.
  assert.equal(nextStamp(new Date(8.64e15).toISOString(), at(1)), at(1));
  assert.equal(latestDate(undefined, "banane"), undefined);
  assert.equal(latestDate(at(1), undefined, at(3), at(2)), at(3));
});
