import test from "node:test";
import assert from "node:assert/strict";
import { MESSAGES, type Messages } from "./i18n/index.ts";
import { LOCALES } from "./locale.ts";
import { EXAMS, EXAM_IDS, examLabel } from "./exams.ts";
import { LIST_SECTIONS, LIST_SECTION_INFO, listSectionInfo } from "./list-sections.ts";
import {
  MOCK_EXAM_RUNS,
  MOCK_FORMATS,
  buildMockExam,
  formatExamDuration,
  mockExamTitle,
  mockPartLabel
} from "./mock-exams.ts";
import { FIGURE_NAMES, figureAlt } from "./figures.ts";
import { parseTAccount, plainText, tAccountAlt } from "./rich-text.ts";
import { timerAnnouncement } from "./exam-timer.ts";
import { dueByDay } from "./stats.ts";
import {
  AUTHORED_CHOICE_EYEBROWS,
  AUTHORED_CHOICE_FACES,
  authoredChoiceEyebrow,
  authoredChoiceFaces,
  type AuthoredChoiceKind
} from "./quiz-options.ts";
import {
  ENCOURAGEMENT_PHRASES,
  MOTIVATION_PHRASES,
  encouragementFor,
  encouragementPhrases,
  motivationFor,
  motivationPhrases
} from "./motivation.ts";
import { buildFeedbackUrl } from "./app-version.ts";
import { DEMO_LIST_LANGUAGE, DEMO_LIST_TITLE } from "./demo-list.ts";
import { createLocalCopy, normalizeList, parseExportPayload } from "./vocabulary-storage.ts";
import { EXPORT_APP_ID, EXPORT_VERSION } from "./export-format.ts";
import { builtinListsFor } from "./builtin-vocabulary.ts";

// The localized accessors of the shared modules (task 2.0 of the Hebrew
// version): each returns the French text by default — so every existing caller
// keeps its meaning — and the text of another dictionary when given one. There
// is no Hebrew for these screens yet, so the other dictionary is a fake one,
// built from the French by marking every text: `⟦…⟧`.

const mark = (text: string) => `⟦${text}⟧`;

const marked = (value: unknown): unknown => {
  if (typeof value === "string") {
    return mark(value);
  }
  if (typeof value === "function") {
    const fn = value as (...args: unknown[]) => string;
    // Keep the arity: the parity test compares it.
    return Object.defineProperty((...args: unknown[]) => mark(fn(...args)), "length", {
      value: fn.length
    });
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, marked(child)]));
  }
  return value;
};

const FAKE = marked(MESSAGES.fr) as Messages;
const fr = MESSAGES.fr;

test("the fake dictionary differs from French in every text", () => {
  assert.notEqual(FAKE.timer.timeUp, fr.timer.timeUp);
  assert.equal(FAKE.timer.timeUp, mark(fr.timer.timeUp));
});

test("exams: names, sections, the French tables derived from the dictionary", () => {
  for (const id of EXAM_IDS) {
    assert.equal(examLabel(id), fr.exams.names[id]);
    assert.equal(EXAMS[id].label, examLabel(id));
    assert.equal(examLabel(id, FAKE), mark(fr.exams.names[id]));
  }
  for (const section of LIST_SECTIONS) {
    assert.deepEqual(listSectionInfo(section), LIST_SECTION_INFO[section]);
    assert.deepEqual(listSectionInfo(section, FAKE), {
      label: mark(fr.exams.sections[section].label),
      description: mark(fr.exams.sections[section].description)
    });
  }
});

test("mock exams: titles, durations, part labels, the virtual list", () => {
  assert.equal(mockExamTitle("blanc-2"), "Examen blanc 2");
  assert.equal(mockExamTitle("complet"), "Examen complet");
  assert.equal(mockExamTitle("blanc-2", FAKE), mark("Examen blanc 2"));
  assert.equal(mockExamTitle("complet", FAKE), mark("Examen complet"));

  assert.equal(formatExamDuration(1440), "24 min");
  assert.equal(formatExamDuration(21120), "5 h 52");
  assert.equal(formatExamDuration(1440, FAKE), mark("24 min"));
  assert.equal(formatExamDuration(3600, FAKE), mark("1 h"));

  for (const parts of Object.values(MOCK_FORMATS)) {
    for (const part of parts) {
      assert.equal(mockPartLabel(part), part.label);
      assert.equal(mockPartLabel(part, FAKE), mark(part.label));
    }
  }
  assert.equal(MOCK_FORMATS.yael[0].label, "Phrases à compléter et reformulation");

  const lists = builtinListsFor("fr");
  for (const exam of EXAM_IDS) {
    for (const run of MOCK_EXAM_RUNS) {
      const french = buildMockExam(exam, lists, run);
      const other = buildMockExam(exam, lists, run, FAKE);
      assert.ok(french && other, `${exam} ${run}`);
      assert.equal(french.title, mockExamTitle(run));
      assert.equal(french.list.title, EXAMS[exam].label);
      assert.equal(other.title, mark(french.title));
      assert.equal(other.list.title, mark(french.list.title));
      assert.deepEqual(
        other.sections,
        french.sections.map((section) => ({ ...section, label: mark(section.label) }))
      );
      // Only the texts change: same cards, same order (the full exam is reshuffled
      // per run, so compare it as a set).
      const ids = (mock: typeof french) => mock.list.items.map((item) => item.id);
      assert.deepEqual(
        run === "complet" ? [...ids(other)].sort() : ids(other),
        run === "complet" ? [...ids(french)].sort() : ids(french)
      );
    }
  }
});

test("figures: every registered drawing has a French alt, and only those", () => {
  assert.deepEqual(Object.keys(fr.figures.alt).sort(), [...FIGURE_NAMES].sort());
  for (const name of FIGURE_NAMES) {
    assert.equal(figureAlt(name), (fr.figures.alt as Record<string, string>)[name]);
    assert.equal(figureAlt(name, FAKE), mark(figureAlt(name)));
    assert.equal(plainText(`a [[fig:${name}]] b`, FAKE), `a ${mark(figureAlt(name))} b`);
  }
  // Not a drawing: the name, in every language.
  assert.equal(figureAlt("nope"), "nope");
  assert.equal(figureAlt("nope", FAKE), "nope");
  assert.equal(figureAlt("toString", FAKE), "toString");
});

test("T-accounts in words", () => {
  const account = parseTAccount("Banque|100 (1); 20 (2)|—|80 (חובה)")!;
  assert.equal(
    tAccountAlt(account),
    "Compte en T Banque — חובה : 100 (1), 20 (2) ; זכות : rien ; solde 80 (חובה)"
  );
  assert.equal(tAccountAlt(account, FAKE), mark(tAccountAlt(account)));
  assert.equal(
    plainText("x [[T:Banque|100 (1); 20 (2)|—|80 (חובה)]] y", FAKE),
    `x ${mark(tAccountAlt(account))} y`
  );
  // Text without markup does not depend on the language.
  assert.equal(plainText("prix \\$ 10", FAKE), "prix $ 10");
});

test("the timer's announcements", () => {
  assert.equal(timerAnnouncement(0, FAKE), mark("Temps écoulé."));
  assert.equal(timerAnnouncement(30_000, FAKE), mark("Il reste moins d’une minute."));
  assert.equal(timerAnnouncement(30_000), "Il reste moins d’une minute.");
  assert.equal(timerAnnouncement(120_000, FAKE), "");
});

test("the due forecast's day labels", () => {
  const french = dueByDay([], "2026-12-13T10:00:00", 10).map((bucket) => bucket.label);
  assert.deepEqual(french.slice(0, 2), ["aujourd'hui", "demain"]);
  assert.equal(french[2], new Intl.DateTimeFormat("fr-FR", { weekday: "short" }).format(new Date(2026, 11, 15)));
  assert.equal(french[7], "20/12");
  assert.deepEqual(
    dueByDay([], "2026-12-13T10:00:00", 10, FAKE).map((bucket) => bucket.label),
    french.map(mark)
  );
});

test("authored-choice eyebrows and flashcard faces", () => {
  const kinds = Object.keys(AUTHORED_CHOICE_EYEBROWS) as AuthoredChoiceKind[];
  assert.deepEqual(kinds, ["restatement", "entry", "taccount", "order", "answer"]);
  for (const kind of kinds) {
    assert.equal(authoredChoiceEyebrow(kind), AUTHORED_CHOICE_EYEBROWS[kind]);
    assert.equal(authoredChoiceEyebrow(kind, FAKE), mark(AUTHORED_CHOICE_EYEBROWS[kind]));
    assert.deepEqual(authoredChoiceFaces(kind), AUTHORED_CHOICE_FACES[kind]);
    assert.deepEqual(authoredChoiceFaces(kind, FAKE), AUTHORED_CHOICE_FACES[kind].map(mark));
  }
  assert.deepEqual(AUTHORED_CHOICE_FACES.restatement, ["Phrase", "Même sens"]);
});

test("motivation: phrases in draw order, drawn from the given dictionary", () => {
  assert.deepEqual(motivationPhrases(), MOTIVATION_PHRASES);
  assert.deepEqual(encouragementPhrases(), ENCOURAGEMENT_PHRASES);
  assert.equal(MOTIVATION_PHRASES[0], "{n} mots déjà, tu avances bien !");
  assert.equal(ENCOURAGEMENT_PHRASES.length, 10);
  assert.deepEqual(motivationPhrases(FAKE), MOTIVATION_PHRASES.map(mark));
  assert.equal(motivationFor(20, null, () => 0), "20 mots déjà, tu avances bien !");
  assert.equal(motivationFor(20, null, () => 0, FAKE), mark("20 mots déjà, tu avances bien !"));
  assert.equal(encouragementFor(10, () => 0, FAKE), mark(ENCOURAGEMENT_PHRASES[0]));
  assert.equal(encouragementFor(80, () => 0, FAKE), null);
});

test("every language keeps the `{n}` convention: a phrase shown is never drawn again", () => {
  for (const messages of [...LOCALES.map((locale) => MESSAGES[locale]), FAKE]) {
    const phrases = motivationPhrases(messages);
    assert.ok(phrases.some((phrase) => phrase.includes("{n}")));
    for (const template of phrases) {
      const shown = template.split("{n}").join("10");
      for (const roll of [0, 0.25, 0.5, 0.75, 0.999]) {
        const next = motivationFor(20, shown, () => roll, messages);
        assert.notEqual(next, template.split("{n}").join("20"));
      }
    }
  }
});

test("the feedback e-mail", () => {
  const french = buildFeedbackUrl();
  const other = buildFeedbackUrl(FAKE);
  assert.ok(french && other);
  const params = (url: string) => new URLSearchParams(url.slice(url.indexOf("?") + 1));
  assert.match(params(french).get("subject") ?? "", /^Mila — retour beta \(/);
  assert.equal(params(other).get("subject"), mark(params(french).get("subject") ?? ""));
  assert.equal(params(other).get("body"), mark(params(french).get("body") ?? ""));
  assert.ok(!other.includes("+"), "spaces are %20, not +");
});

test("texts written into storage: untitled list, local copy, demo list", () => {
  const untitled = normalizeList({ id: "x", createdAt: "a", updatedAt: "b" });
  assert.equal(untitled.title, "Liste sans titre");
  assert.equal(normalizeList({ id: "x", createdAt: "a", updatedAt: "b" }, FAKE).title, mark("Liste sans titre"));
  // A stored title is data: never rewritten.
  assert.equal(normalizeList({ id: "x", title: "Mes mots" }, FAKE).title, "Mes mots");

  const list = normalizeList({ id: "x", title: "Liste" });
  assert.equal(createLocalCopy(list).title, "Liste (copie locale)");
  assert.equal(createLocalCopy(list, FAKE).title, mark("Liste (copie locale)"));

  const payload = { app: EXPORT_APP_ID, version: EXPORT_VERSION, lists: [{ id: "y", items: [] }] };
  assert.equal(parseExportPayload(payload).lists[0].title, "Liste sans titre");
  assert.equal(parseExportPayload(payload, FAKE).lists[0].title, mark("Liste sans titre"));

  assert.equal(DEMO_LIST_TITLE, fr.storage.demo.title);
  assert.equal(DEMO_LIST_LANGUAGE, fr.storage.demo.language);
  assert.equal(DEMO_LIST_TITLE, "Démo — anglais › français");
});
