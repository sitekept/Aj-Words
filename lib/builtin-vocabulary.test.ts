import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolveBuiltinEntry, shownBuiltinEntries, type BuiltinVocabularyEntry } from "./builtin-catalogue.ts";
import { CLOZE_RE } from "./cloze.ts";
import { isExamId } from "./exams.ts";
import { isListSection } from "./list-sections.ts";
import { normalizeCourse } from "./courses.ts";
import { authoredDistractors, isRestatementItem } from "./quiz-options.ts";
import { resolveSpeechLangs } from "./speech.ts";
import { RETIRED_BUILTIN_IDS } from "./retired-lists.ts";
import { hasRichMarkup, parseRichText } from "./rich-text.ts";

const require = createRequire(import.meta.url);
const seedData = require("./builtin-vocabulary-data.json") as unknown;

// This file is the curated library: the lists every tester receives, and the
// only ones they can get, in the NEXT_PUBLIC_CURATED_LIBRARY build. It is
// edited by hand, so the tests below guard what a hand edit can quietly get
// wrong.
//
// It used to ship 19 lists (Darija + Hebrew Quizlet units, 1080 words) carrying
// their original owner's real study progress, which every tester would have seen
// as their own. Hence the progress guard rather than a trust-the-script policy.

type SeedEntry = {
  id?: unknown;
  title?: unknown;
  exam?: unknown;
  section?: unknown;
  course?: unknown;
  terms?: unknown;
  items?: unknown;
  testHistory?: unknown;
};

/** The whole file, retired lists and cards included. */
const allEntries = (): SeedEntry[] => {
  assert.ok(Array.isArray(seedData), "the seed file must be a JSON array");
  return seedData as SeedEntry[];
};
/** What a learner can see: the content checks run on this. */
const entries = (): SeedEntry[] =>
  shownBuiltinEntries(allEntries() as unknown as BuiltinVocabularyEntry[]) as unknown as SeedEntry[];

test("the seed file is an array, so the module cannot crash at import time", () => {
  // lib/builtin-vocabulary.ts is evaluated at import time by the only page and
  // calls .map() on this data. An object here used to throw
  // "builtinVocabulary.map is not a function" during `next build` and at
  // hydration, with no error boundary to catch it. The module now guards with
  // Array.isArray, but keeping the data file's shape pinned is cheaper than
  // relying on the guard.
  assert.equal(Array.isArray(seedData), true);
});

test("every bundled list has an id and a title", () => {
  for (const entry of allEntries()) {
    assert.equal(typeof entry.id, "string", "a bundled list needs an id");
    assert.ok((entry.id as string).trim(), "a bundled list needs a non-empty id");
    assert.equal(typeof entry.title, "string");
    assert.ok((entry.title as string).trim());
  }
});

test("no bundled id is a retired one", () => {
  // A retired id is tombstoned on load (lib/retired-lists.ts), so reusing one
  // would make the list vanish from every library with no message at all —
  // `isRetiredBuiltinList` puts the tombstone ahead of the live bundle on
  // purpose, because the stored data under that id belongs to the old list.
  for (const entry of allEntries()) {
    assert.equal(
      RETIRED_BUILTIN_IDS.has(entry.id as string),
      false,
      `${String(entry.id)} is tombstoned — give the new list a fresh id`
    );
  }
});

test("bundled ids are unique", () => {
  const ids = allEntries().map((entry) => entry.id as string);
  assert.equal(new Set(ids).size, ids.length, "two bundled lists share an id");
});

test("the bundle ships content only — never anyone's progress", () => {
  // The shape IS the guard. lib/builtin-vocabulary.ts compiles `terms` through
  // `makeItems`, which hard-codes fresh cards (status "new", box 0, no
  // attempts); `items` goes through `makeSnapshotItems`, which preserves
  // whatever progress the JSON carries. So a bundle built from `terms` cannot
  // leak practice history even if the export it came from was full of it.
  for (const entry of allEntries()) {
    assert.ok(
      Array.isArray(entry.terms),
      `${String(entry.id)} must use "terms" (content only), not "items"`
    );
    assert.equal(
      entry.items,
      undefined,
      `${String(entry.id)} uses "items", which carries progress into the bundle`
    );
    assert.equal(
      entry.testHistory,
      undefined,
      `${String(entry.id)} carries testHistory — that is someone's quiz history`
    );

    for (const term of entry.terms as Array<Record<string, unknown>>) {
      assert.equal(typeof term.word, "string");
      assert.equal(typeof term.translation, "string");
      for (const progressField of [
        "status",
        "attempts",
        "correctCount",
        "wrongCount",
        "correctStreak",
        "wrongStreak",
        "box",
        "dueAt",
        "stability",
        "difficulty",
        "lastTestedAt",
        "lastWrongAt"
      ]) {
        assert.equal(
          progressField in term,
          false,
          `${String(entry.id)}: a bundled term must not carry "${progressField}"`
        );
      }
    }
  }
});

test("every bundled list has a valid section", () => {
  // Same silent drop as `exam` (normalizeListSection): a typo would hide the
  // list from its exam's home screen instead of failing.
  for (const entry of entries()) {
    assert.ok(
      isListSection(entry.section),
      `${String(entry.id)} has a missing or unknown section "${String(entry.section)}"`
    );
  }
});

/** A bundled term as the runtime helpers of lib/quiz-options.ts see it. */
const asCard = (term: Record<string, unknown>) => ({
  word: String(term.word ?? ""),
  translation: String(term.translation ?? ""),
  ...(Array.isArray(term.distractors)
    ? { distractors: (term.distractors as unknown[]).map((value) => String(value)) }
    : {})
});

test("hand-written distractors are three or more, distinct, and never the answer", () => {
  // Checked through the runtime's own filter (authoredDistractors: trimmed,
  // folded like the answer checker, the answer excluded), so a distractor the
  // quiz would silently drop — a folded duplicate, the answer with another
  // accent — fails here instead of quietly costing the card its options.
  for (const entry of entries()) {
    for (const term of (entry.terms ?? []) as Array<Record<string, unknown>>) {
      if (term.distractors === undefined) {
        continue;
      }
      const where = `${String(entry.id)} « ${String(term.word)} »`;
      assert.ok(Array.isArray(term.distractors), `${where}: distractors must be an array`);
      const raw = term.distractors as unknown[];
      const usable = authoredDistractors(asCard(term));
      assert.ok(usable.length >= 3, `${where}: needs at least 3 usable distractors`);
      assert.equal(
        usable.length,
        raw.length,
        `${where}: a distractor is blank, a (folded) duplicate, or equals the answer`
      );
    }
  }
});

test("a non-cloze card with distractors only appears in a restatement list or a course list", () => {
  // The runtime decides authored choice by the card's shape (isRestatementItem):
  // such a card is choice-only. On an exam list it is a restatement (« Choisis
  // la phrase de même sens »), so outside a restatement section it would be a
  // surprise. A personal course list (`exam: null`) may carry them: there they
  // are questions with hand-written traps (journal entries, T-accounts…),
  // labelled by authoredChoiceKind.
  for (const entry of entries()) {
    if (entry.exam === null) continue;
    for (const term of (entry.terms ?? []) as Array<Record<string, unknown>>) {
      const card = asCard(term);
      const nonClozeWithDistractors =
        term.distractors !== undefined && !CLOZE_RE.test(card.translation);
      if (nonClozeWithDistractors || isRestatementItem(card)) {
        assert.equal(
          entry.section,
          "restatement",
          `${String(entry.id)} « ${card.word} » is restatement-shaped but the list's section is "${String(entry.section)}"`
        );
      }
    }
  }
});

test("every card of a restatement list is restatement-shaped", () => {
  // ListDetail hides « Quiz écrit » only when every card is one (the same
  // predicate QuizRunner uses), so a stray card would bring the mode back.
  for (const entry of entries()) {
    if (entry.section !== "restatement") {
      continue;
    }
    for (const term of (entry.terms ?? []) as Array<Record<string, unknown>>) {
      assert.ok(
        isRestatementItem(asCard(term)),
        `${String(entry.id)} « ${String(term.word)} » is not a restatement card (non-cloze, 3+ usable distractors)`
      );
    }
  }
});

test("every bundled list has a valid exam id, or null for a personal list", () => {
  // lib/builtin-vocabulary.ts drops an unknown exam silently (the library then
  // files the list under « Listes personnalisées »), so a typo in the data file
  // would quietly mis-group a list instead of failing. The key is therefore
  // required: an exam id, or an explicit `null` for a personal list (course
  // terms, formulas… — no exam, shown whatever exam the student chose).
  for (const entry of entries()) {
    assert.ok(
      "exam" in entry,
      `${String(entry.id)} has no "exam" key (use null for a personal list)`
    );
    assert.ok(
      entry.exam === null || isExamId(entry.exam),
      `${String(entry.id)} has an unknown exam "${String(entry.exam)}"`
    );
  }
});

test("a bundled course is clean, and only on personal lists", () => {
  // Courses split « Listes personnalisées » into sub-groups; an exam list is
  // never shown there, so a course on it would be silently ignored. A course
  // must also be stored as normalizeCourse leaves it (no stray spaces, not
  // empty, not too long), or the data file and the screen would disagree.
  for (const entry of entries()) {
    if (!("course" in entry)) {
      continue;
    }
    assert.equal(
      entry.exam,
      null,
      `${String(entry.id)} has a course but an exam: courses are for personal lists`
    );
    assert.equal(
      normalizeCourse(entry.course),
      entry.course,
      `${String(entry.id)} has a course that is not normalized: "${String(entry.course)}"`
    );
  }
});

test("« Mots ilan Berenstein » is a personal list, not YAEL content", () => {
  // Geometry vocabulary of the Bar-Ilan mechina: filed under YAEL it was drawn
  // into the YAEL « Examen de test » and hidden from AMIRNET students.
  const ilan = entries().find((entry) => entry.id === "yael-mots-ilan-berenstein");
  assert.ok(ilan, "the Ilan Berenstein list is still bundled under its id");
  assert.equal(ilan.exam, null);
});

type Term = { word: string; translation: string };
const termsOf = (entry: SeedEntry) => entry.terms as Term[];
const isClozeList = (entry: SeedEntry) =>
  String(entry.title).includes("Phrases à compléter");

test("every bundled list has at least 4 terms", () => {
  for (const entry of entries()) {
    assert.ok(termsOf(entry).length >= 4, `${String(entry.id)} has too few terms`);
  }
});

test("within a list, no word and no translation appears twice", () => {
  for (const entry of entries()) {
    const words = new Set<string>();
    const translations = new Set<string>();
    for (const term of termsOf(entry)) {
      // One exception: on a course list, a question with hand-written traps
      // is always asked translation -> word, so its answer may be shared (ten
      // accounts are all « Actif · augmente en חובה »); its prompt may not.
      const sharedAnswer = entry.exam === null && isRestatementItem(asCard(term as never));
      assert.equal(
        !sharedAnswer && words.has(term.word),
        false,
        `${String(entry.id)}: duplicate word "${term.word}"`
      );
      assert.equal(
        translations.has(term.translation),
        false,
        `${String(entry.id)}: duplicate translation "${term.translation}"`
      );
      words.add(term.word);
      translations.add(term.translation);
    }
  }
});

test("cloze lists have exactly one blank per card, and only they do", () => {
  for (const entry of entries()) {
    for (const term of termsOf(entry)) {
      const runs = term.translation.match(/_{2,}/g) ?? [];
      if (isClozeList(entry)) {
        assert.ok(
          CLOZE_RE.test(term.translation),
          `${String(entry.id)}: "${term.word}" has no blank`
        );
        assert.equal(
          runs.length,
          1,
          `${String(entry.id)}: "${term.word}" must have exactly one blank run`
        );
      } else {
        assert.equal(
          runs.length,
          0,
          `${String(entry.id)}: "${term.word}" has a blank but the list is not a cloze list`
        );
      }
    }
  }
});

test("the bundle contains no Hebrew niqqud", () => {
  // U+0591–U+05C7 are the cantillation and vowel points; U+05BE (maqaf, the
  // Hebrew hyphen) is ordinary punctuation and is allowed.
  const niqqud = /[\u0591-\u05BD\u05BF-\u05C7]/;
  for (const entry of allEntries()) {
    assert.equal(niqqud.test(JSON.stringify(entry)), false, `${String(entry.id)} has niqqud`);
  }
});

test("bundled language names resolve to speech languages", () => {
  assert.deepEqual(resolveSpeechLangs("Anglais / Français"), {
    word: "en",
    translation: "fr"
  });
  assert.deepEqual(resolveSpeechLangs("Hébreu / Français"), {
    word: "he",
    translation: "fr"
  });
});

test("a bundled list has enough distinct answers for multiple choice", () => {
  // `canUseChoice` (lib/quiz-options.ts) needs 4 distinct translations, or the
  // choice-based modes fall back to written and sit there greyed out. A curated
  // list that cannot exercise them wastes half the thing testers are testing.
  for (const entry of entries()) {
    const answers = new Set(
      (entry.terms as Array<Record<string, unknown>>).map((term) =>
        String(term.translation)
      )
    );
    assert.ok(
      answers.size >= 4,
      `${String(entry.id)} has ${answers.size} distinct answers; choice modes need 4`
    );
  }
});

const CARD_FIELDS = ["word", "translation", "note", "example"] as const;

/** Every (list, card, field, text) of the bundle, for the markup guards. */
const cardFields = () =>
  entries().flatMap((entry) =>
    termsOf(entry).flatMap((term) =>
      CARD_FIELDS.flatMap((field) => {
        const value = (term as Record<string, unknown>)[field];
        return typeof value === "string"
          ? [{ where: `${String(entry.id)} / "${term.word}" / ${field}`, value }]
          : [];
      })
    )
  );

test("every math segment of the bundle compiles with KaTeX", () => {
  const katex = require("katex") as {
    renderToString: (tex: string, options: { throwOnError: boolean }) => string;
  };
  for (const { where, value } of cardFields()) {
    for (const segment of parseRichText(value)) {
      if (segment.kind !== "math") continue;
      assert.doesNotThrow(
        () => katex.renderToString(segment.value, { throwOnError: true }),
        `${where}: invalid LaTeX « ${segment.value} »`
      );
    }
  }
});

test("every dollar sign in the bundle is escaped or part of a parsed math segment", () => {
  // A `$` with no partner is plain text by design (lib/rich-text.ts), so a
  // typo in a formula would silently show raw TeX. Guard: after removing the
  // math/code segments and the `\$` escapes, no `$` may remain.
  for (const { where, value } of cardFields()) {
    const leftover = parseRichText(value)
      .filter((segment) => segment.kind === "text")
      .map((segment) => segment.value)
      .join("");
    // Text segments are already unescaped (`\$` → `$`), so look at the source:
    // keep only the source outside the parsed non-text segments.
    let outside = "";
    let cursor = 0;
    for (const segment of parseRichText(value)) {
      if (segment.kind === "text") continue;
      outside += value.slice(cursor, segment.start);
      cursor = segment.end;
    }
    outside += value.slice(cursor);
    assert.equal(
      /(^|[^\\])\$/.test(outside),
      false,
      `${where}: unmatched or unparsed "$" (${leftover})`
    );
  }
});

test("a list whose cards carry markup has at least 4 cards", () => {
  for (const entry of entries()) {
    const marked = termsOf(entry).some((term) =>
      CARD_FIELDS.some((field) => {
        const value = (term as Record<string, unknown>)[field];
        return typeof value === "string" && hasRichMarkup(value);
      })
    );
    if (marked) assert.ok(termsOf(entry).length >= 4, `${String(entry.id)} has too few cards`);
  }
});

// ---------------------------------------------------------------------------
// The Hebrew version (lib/builtin-catalogue.ts for the shape of the `he`
// blocks, lib/bundle-language-rules.ts for the rules). Each checker is proved
// on fixtures in lib/bundle-language-rules.test.ts — the real bundle has no
// Hebrew yet, so until phase 3 these pass trivially on it.

const languageRules = await import("./bundle-language-rules.ts");
const compileTex = (tex: string) => {
  (require("katex") as {
    renderToString: (tex: string, options: { throwOnError: boolean; strict: string }) => string;
  }).renderToString(tex, { throwOnError: true, strict: "ignore" });
};
const bundleEntries = () =>
  entries() as unknown as Parameters<typeof languageRules.checkHebrewBundle>[0];
const assertNoViolation = (
  violations: ReturnType<typeof languageRules.checkHebrewBundle>
) => assert.deepEqual(violations, [], languageRules.formatViolations(violations));

test("the he blocks hold only what can be localized, terms only, no progress", () => {
  assertNoViolation(languageRules.checkTranslationShape(bundleEntries()));
});

test("rule 1: every content check also passes on the lists resolved in Hebrew", () => {
  assertNoViolation(languageRules.checkResolvedContent(bundleEntries(), "he", { compileTex }));
});

test("rule 1 mirrors the checks above: the French lists pass it too", () => {
  assertNoViolation(languageRules.checkResolvedContent(bundleEntries(), "fr", { compileTex }));
});

// Rule 1 runs every bundle test above on the lists resolved in Hebrew. It is a
// hand-written mirror (checkResolvedContent), so this ties the two together:
// each bundle test above names the rule-1 check that mirrors it, or why the
// language cannot change what it guards. A bundle test added above without an
// entry here fails, so a new guard never silently skips the Hebrew lists.
const HEBREW_MIRRORS: Record<string, string> = {
  "the seed file is an array, so the module cannot crash at import time": "not per language: the file itself",
  "every bundled list has an id and a title": "title (ids are never localized)",
  "no bundled id is a retired one": "not per language: ids are never localized",
  "bundled ids are unique": "not per language: ids are never localized",
  "the bundle ships content only — never anyone's progress": "shape: terms-only, progress (checkTranslationShape)",
  "every bundled list has a valid section": "not per language: section is never localized",
  "hand-written distractors are three or more, distinct, and never the answer": "distractors",
  "a non-cloze card with distractors only appears in a restatement list or a course list": "restatement",
  "every card of a restatement list is restatement-shaped": "restatement",
  "every bundled list has a valid exam id, or null for a personal list": "not per language: exam is never localized",
  "a bundled course is clean, and only on personal lists": "course",
  "« Mots ilan Berenstein » is a personal list, not YAEL content": "not per language: exam is never localized",
  "every bundled list has at least 4 terms": "min-terms",
  "within a list, no word and no translation appears twice": "duplicates",
  "cloze lists have exactly one blank per card, and only they do": "blanks",
  "the bundle contains no Hebrew niqqud": "not per language: it scans the raw entries, `he` blocks included",
  "bundled language names resolve to speech languages": "speech",
  "a bundled list has enough distinct answers for multiple choice": "distinct-answers",
  "every math segment of the bundle compiles with KaTeX": "katex",
  "every dollar sign in the bundle is escaped or part of a parsed math segment": "dollars",
  "a list whose cards carry markup has at least 4 cards": "markup-min-cards"
};

test("every bundle test above has its Hebrew mirror in rule 1", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL(import.meta.url), "utf8");
  const frenchPart = source.slice(0, source.indexOf("const languageRules ="));
  const names = [...frenchPart.matchAll(/^test\(\s*"((?:[^"\\]|\\.)*)"/gm)].map((match) => match[1]);
  assert.ok(names.length >= 20, `found only ${names.length} bundle tests`);
  const checks = new Set<string>(languageRules.RESOLVED_CONTENT_CHECKS);
  for (const name of names) {
    const mirror = HEBREW_MIRRORS[name];
    assert.ok(mirror, `the bundle test « ${name} » has no Hebrew mirror: add its check to checkResolvedContent (lib/bundle-language-rules.ts) and name it in HEBREW_MIRRORS`);
    const check = mirror.split(" ")[0];
    assert.ok(
      mirror.startsWith("not per language:") || mirror.startsWith("shape:") || checks.has(check),
      `« ${name} » names « ${check} », which is not a rule-1 check`
    );
  }
  for (const name of Object.keys(HEBREW_MIRRORS)) {
    assert.ok(names.includes(name), `HEBREW_MIRRORS names a test that no longer exists: « ${name} »`);
  }
});

test("rule 2: no French in a list that has a Hebrew version", () => {
  assertNoViolation(languageRules.checkNoFrench(bundleEntries()));
});

test("rule 3: formulas, figures and T-accounts are identical in both languages", () => {
  assertNoViolation(languageRules.checkMarkupParity(bundleEntries()));
});

test("rule 4: no Hebrew prose answer splits into synonyms", () => {
  assertNoViolation(languageRules.checkSingleAnswer(bundleEntries()));
});

test("an exam exists in Hebrew only if all its lists do", () => {
  assertNoViolation(languageRules.checkExamCompleteness(bundleEntries()));
});

test("the Hebrew language names resolve to speech languages", () => {
  assert.deepEqual(resolveSpeechLangs("אנגלית / עברית"), { word: "en", translation: "he" });
  assert.deepEqual(resolveSpeechLangs("עברית / עברית"), { word: "he", translation: "he" });
  assert.deepEqual(resolveSpeechLangs("עברית / צרפתית"), { word: "he", translation: "fr" });
  assert.deepEqual(resolveSpeechLangs("עברית"), { word: "he" });
});

// ---------------------------------------------------------------------------
// Question lists (`termFirst`: the micro-economics course): one direction,
// question → answer, multiple choice in every mode, every trap hand-written.

const questionLists = (locale: "fr" | "he") =>
  shownBuiltinEntries(allEntries() as unknown as BuiltinVocabularyEntry[])
    .filter((entry) => entry.termFirst)
    .map((entry) => resolveBuiltinEntry(entry, locale));
const FIGURE_ONLY = /^\[\[fig:[^\]]+\]\]$/;
/** « $MC(x) = … » → « MC(x) »; null when the option is no equation. */
const leftSide = (option: string) =>
  /^\$([^$=]*?)=/.exec(option)?.[1].replace(/\s/g, "") ?? null;

test("every card of a question list is multiple choice, with its own traps", () => {
  assert.ok(questionLists("fr").length > 0);
  for (const locale of ["fr", "he"] as const) {
    for (const entry of questionLists(locale)) {
      for (const term of entry.terms ?? []) {
        assert.ok(isRestatementItem(term as never), `${entry.id} (${locale}): « ${term.translation} »`);
      }
    }
  }
});

/**
 * What the browser moves around in a mixed line: a digit, a formula or a comma
 * that follows a letter of the other direction with no word in between joins
 * that letter. « type א : 1 X » is then read « type 1 : א X », another question.
 */
function reorderedPart(text: string, locale: "fr" | "he"): string | null {
  const plain = text.replace(/\[\[[^\]]*\]\]/g, "§").replace(/\$[^$]*\$/g, "§");
  const first = plain.match(/[A-Za-zÀ-ÿא-ת]/)?.[0] ?? "";
  const rtl = locale === "he" ? /[א-ת]/.test(plain) : /[א-ת]/.test(first);
  const other = rtl ? "A-Za-zÀ-ÿ" : "א-ת";
  const gap = "[^A-Za-zÀ-ÿא-ת]*?";
  return plain.match(new RegExp(`[${other}]${gap}(?:\\d|[§·,;:]${gap}[${other}])`))?.[0] ?? null;
}

test("no digit of a question list is moved next to another word by the two directions", () => {
  assert.equal(reorderedPart("10 travailleurs de type א : 1 X", "fr"), "א : 1");
  assert.equal(reorderedPart("כל אחד 4 Y. 8 עובדים", "he"), "Y. 8");
  assert.equal(reorderedPart("Le type א fait 1 X", "fr"), null);
  for (const locale of ["fr", "he"] as const) {
    for (const entry of questionLists(locale)) {
      for (const term of entry.terms ?? []) {
        for (const text of [term.translation, term.word, term.note ?? "", ...(term.distractors ?? [])]) {
          assert.equal(reorderedPart(text, locale), null, `${entry.id} (${locale}): « ${text} »`);
        }
      }
    }
  }
});

test("the options of a question list do not give the answer away by their form", () => {
  for (const locale of ["fr", "he"] as const) {
    for (const entry of questionLists(locale)) {
      for (const term of entry.terms ?? []) {
        const options = [term.word, ...(term.distractors ?? [])];
        const where = `${entry.id} (${locale}): « ${term.translation} »`;
        assert.equal(
          new Set(options.map(leftSide)).size,
          1,
          `${where} — every option starts with the same left-hand side, or none does`
        );
        const drawings = options.filter((option) => /\[\[fig:/.test(option));
        assert.ok(
          drawings.length === 0 || options.every((option) => FIGURE_ONLY.test(option)),
          `${where} — a graph is only ever offered among graphs`
        );
      }
    }
  }
});
