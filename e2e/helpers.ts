import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export interface WordPair {
  word: string;
  translation: string;
}

export const EXAM_CHOICE_KEY = "ajwords.v1.exam";

/**
 * Remembers an exam before the app loads, as if the student had already chosen
 * it on the welcome screen (lib/exam-choice.ts). Only when none is stored, so a
 * choice the test makes later survives its reloads.
 */
export const seedExamChoice = async (page: Page, exam = "amirnet") => {
  await page.addInitScript(
    ({ key, value }) => {
      if (!window.localStorage.getItem(key)) {
        window.localStorage.setItem(key, value);
      }
    },
    { key: EXAM_CHOICE_KEY, value: exam }
  );
};

/**
 * Loads the app past the first-visit welcome screen and waits for hydration.
 * The library heading is visible on both desktop and mobile whenever no list
 * is selected. The welcome screen itself is covered by exam-home.spec.ts.
 */
export const gotoHome = async (page: Page) => {
  await seedExamChoice(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
};

/**
 * Creates a local list through the "Nouvelle liste" modal, seeding words via the
 * Quizlet-paste textarea (tab-separated pairs) in one shot. Lands on the
 * list detail view.
 */
export const createListWithTerms = async (
  page: Page,
  title: string,
  pairs: WordPair[]
) => {
  await page.getByRole("button", { name: "Nouvelle liste" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Créer une liste" })
  ).toBeVisible();
  await dialog.getByLabel("Nom de la liste").fill(title);
  if (pairs.length) {
    await dialog
      .getByLabel("Lignes importées")
      .fill(pairs.map((pair) => `${pair.word}\t${pair.translation}`).join("\n"));
  }
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: title })
  ).toBeVisible();
};

/** Adds one word through the "Ajouter un mot" modal on the current list. */
export const addWordViaModal = async (page: Page, pair: WordPair) => {
  await page.getByRole("button", { name: "Ajouter un mot" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Ajouter un mot" })
  ).toBeVisible();
  // Substring label match: the visible label text ends with the required "*".
  // Scoped to the dialog, "Mot" and "Traduction" are each unambiguous.
  await dialog.getByLabel("Mot").fill(pair.word);
  await dialog.getByLabel("Traduction").fill(pair.translation);
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog).toBeHidden();
};

/** Starts a study mode from the list detail's mode grid. */
export const startMode = async (page: Page, name: string | RegExp) => {
  await page.getByRole("button", { name, exact: typeof name === "string" }).click();
};

/** The current quiz question's prompt text. */
export const quizPrompt = (page: Page) =>
  page.locator(".question-card").getByRole("heading", { level: 2 });

/**
 * Question order is random (the session pool is shuffled), so the expected
 * answer must always be derived from the displayed prompt via a lookup map.
 */
export const answerMapFor = (
  pairs: WordPair[],
  direction: "forward" | "reverse" = "forward"
) =>
  new Map(
    pairs.map((pair) =>
      direction === "forward"
        ? [pair.word, pair.translation]
        : [pair.translation, pair.word]
    )
  );

/** Two consecutive animation frames — lets pending React commits paint. */
const settleFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );

/**
 * Reads the prompt only once it is stable across two frames. QuizRunner
 * rebuilds (and reshuffles) its question set in a mount effect, so the very
 * first prompt shown can be replaced moments after the quiz view appears.
 */
export const readPrompt = async (page: Page) => {
  let prompt = (await quizPrompt(page).innerText()).trim();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await settleFrames(page);
    const again = (await quizPrompt(page).innerText()).trim();
    if (again === prompt) {
      return prompt;
    }
    prompt = again;
  }
  return prompt;
};

/** Types the given answer into the written input and submits it. */
export const submitWrittenAnswer = async (page: Page, answer: string) => {
  await page.getByLabel("Réponse", { exact: true }).fill(answer);
  await page.getByRole("button", { name: "Valider" }).click();
};

/** Advances past the feedback panel ("Suivant", or "Terminer" on the last). */
export const nextQuestion = async (page: Page, last = false) => {
  await page
    .getByRole("button", { name: last ? "Terminer" : "Suivant" })
    .click();
  if (!last) {
    // The same commit that shows the next question clears the feedback panel,
    // so waiting here prevents reading the previous question's prompt.
    await expect(feedback(page)).toBeHidden();
  }
};

export const feedback = (page: Page) => page.locator(".answer-feedback");

interface BundleEntry {
  exam: string | null;
  he?: { title?: string };
  /** No longer shown, in any language. */
  retired?: boolean;
}

/**
 * The titles the Hebrew library must show, read from the bundle itself
 * (lib/builtin-vocabulary-data.json): the lists that have a Hebrew version,
 * AMIRNET's apart from the course lists (« Listes personnalisées »). The
 * lists without one (YAEL, and `yael-mots-ilan-berenstein`) are hidden in
 * Hebrew, so they are not here. Comparing the screen to these catches a
 * French title or a hidden list showing up in Hebrew without hard-coding 36
 * titles; the specs also fix the counts, so the bundle cannot shrink unseen.
 */
export const hebrewBundleTitles = () => {
  const entries = JSON.parse(
    readFileSync(path.join(process.cwd(), "lib", "builtin-vocabulary-data.json"), "utf8")
  ) as BundleEntry[];
  const titlesOf = (isShown: (entry: BundleEntry) => boolean) =>
    entries.flatMap((entry) =>
      isShown(entry) && !entry.retired && entry.he?.title ? [entry.he.title] : []
    );

  return {
    amirnet: titlesOf((entry) => entry.exam === "amirnet"),
    personal: titlesOf((entry) => entry.exam === null)
  };
};

// ---------------------------------------------------------------------------
// The Hebrew version (lib/builtin-catalogue.ts): what a card says in Hebrew,
// read from the bundle itself, so a spec never hard-codes an answer and never
// imports app code.
// ---------------------------------------------------------------------------

export const LOCALE_KEY = "ajwords.v1.locale";

/**
 * Remembers a language before the app loads, as if the student had already
 * chosen it on the language screen (lib/locale.ts). Only when none is stored,
 * so a switch the test makes later survives its reloads. A spec that uses it
 * starts from an EMPTY storage (`test.use({ storageState: … })`): the
 * default one already holds the French choice.
 */
export const seedLocale = async (page: Page, locale: "fr" | "he" = "he") => {
  await page.addInitScript(
    ({ key, value }) => {
      if (!window.localStorage.getItem(key)) {
        window.localStorage.setItem(key, value);
      }
    },
    { key: LOCALE_KEY, value: locale }
  );
};

/** A bundled card as the Hebrew version shows it (same id as in French). */
export interface HebrewCard {
  /** `<listId>-term-NNN`, positional, the one French uses too. */
  id: string;
  word: string;
  translation: string;
  note: string;
  altAnswers: string[];
  distractors: string[];
}

interface BundleTerm {
  word: string;
  translation: string;
  note?: string;
  altAnswers?: string[];
  distractors?: string[];
  /** Still in the bundle, never shown: its position holds the ids after it. */
  retired?: boolean;
  he?: Partial<Record<"word" | "translation" | "note", string>> &
    Partial<Record<"altAnswers" | "distractors", string[]>>;
}

interface BundleList {
  id: string;
  title: string;
  he?: { title?: string };
  terms?: BundleTerm[];
}

const readBundle = () =>
  JSON.parse(
    readFileSync(path.join(process.cwd(), "lib", "builtin-vocabulary-data.json"), "utf8")
  ) as BundleList[];

const bundledList = (listId: string) => {
  const list = readBundle().find((entry) => entry.id === listId);
  if (!list?.terms) {
    throw new Error(`The bundle has no list "${listId}".`);
  }
  return list;
};

/** The Hebrew title of a bundled list. */
export const hebrewTitleOf = (listId: string) => {
  const title = bundledList(listId).he?.title;
  if (!title) {
    throw new Error(`"${listId}" has no Hebrew title.`);
  }
  return title;
};

/** The French title of a bundled list. */
export const frenchTitleOf = (listId: string) => bundledList(listId).title;

/**
 * The cards of a bundled list in Hebrew, in order: the French card with the
 * fields of its `he` block put over it (a "" or [] removes the field, an
 * absent field keeps the French value), exactly as lib/builtin-catalogue.ts
 * does.
 */
export const hebrewCards = (listId: string): HebrewCard[] =>
  (bundledList(listId).terms ?? []).flatMap((term, index) => {
    if (term.retired) {
      return [];
    }
    const block = term.he ?? {};
    const text = (field: "word" | "translation" | "note"): string =>
      field in block ? (block[field] ?? "") : (term[field] ?? "");
    const texts = (field: "altAnswers" | "distractors"): string[] =>
      field in block ? (block[field] ?? []) : (term[field] ?? []);
    return [{
      id: `${listId}-term-${String(index + 1).padStart(3, "0")}`,
      word: text("word"),
      translation: text("translation"),
      note: text("note"),
      altAnswers: texts("altAnswers"),
      distractors: texts("distractors")
    }];
  });

/** A card in French (the bundle's own fields), for what a switch must keep. */
export const frenchCards = (listId: string): Array<Pick<HebrewCard, "id" | "word" | "translation">> =>
  (bundledList(listId).terms ?? []).flatMap((term, index) =>
    term.retired
      ? []
      : [{
          id: `${listId}-term-${String(index + 1).padStart(3, "0")}`,
          word: term.word,
          translation: term.translation
        }]
  );

/** Whitespace as the browser shows it: runs collapsed, edges trimmed. */
export const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * « Listes personnalisées » shows one block per course, closed until it is
 * opened: opens them all, so every list card is on the page.
 */
export const openAllCourses = async (page: Page) => {
  const toggles = page.locator(".library-course-toggle");
  await expect(toggles.first()).toBeVisible();
  const closed = page.locator('.library-course-toggle[aria-expanded="false"]');
  while ((await closed.count()) > 0) {
    const left = await closed.count();
    await closed.first().focus();
    await page.keyboard.press("Enter");
    await expect(closed).toHaveCount(left - 1);
  }
};
