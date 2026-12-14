import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  answerMapFor,
  createListWithTerms,
  feedback,
  nextQuestion,
  readPrompt,
  seedExamChoice,
  startMode,
  submitWrittenAnswer,
  type WordPair
} from "./helpers";

// The app's language (lib/locale.ts): asked once on a first visit, inferred as
// French for an existing tester, set by a `?lang=` link, changed later from the
// « Langue » control — with a confirmation when an exercise is in progress.
//
// Every other spec runs with the French choice already stored
// (playwright.config.ts). This one starts from an EMPTY storage, and seeds
// what each test needs itself.
test.use({ storageState: { cookies: [], origins: [] } });

const LOCALE_KEY = "ajwords.v1.locale";
const SESSIONS_KEY = "ajwords.v1.quizSessions";
const LIST_ID = "amirnet-mots-01-v2";

const languageHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Choisis ta langue · בחרו שפה" });

const languageCard = (page: Page, name: "Français" | "עברית") =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });

const welcomeHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Bienvenue" });

const stored = (page: Page, key: string) =>
  page.evaluate((storageKey) => window.localStorage.getItem(storageKey), key);

const expectDocument = async (page: Page, lang: "fr" | "he") => {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", lang);
  await expect(html).toHaveAttribute("dir", lang === "he" ? "rtl" : "ltr");
};

/**
 * Presses a button from the keyboard. Used for what is done while the app is
 * in Hebrew: until the right-to-left stylesheet lands (task 1.3) the layout
 * is the French one, mirrored by the browser; the keyboard path does not
 * depend on layout.
 */
const press = async (page: Page, button: Locator) => {
  await button.focus();
  await page.keyboard.press("Enter");
};

/**
 * Records every `lang` the document takes, from the first parse on (the
 * inline script included), so a test can tell a language that flashed before
 * hydration from one the app settled on.
 */
const recordDocumentLangs = async (page: Page) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __langs: string[] }).__langs = seen;
    const record = () => {
      const lang = document.documentElement?.getAttribute("lang");
      if (lang && seen[seen.length - 1] !== lang) {
        seen.push(lang);
      }
    };
    new MutationObserver(record).observe(document, {
      attributes: true,
      attributeFilter: ["lang"],
      childList: true,
      subtree: true
    });
    record();
  });
};

const documentLangs = (page: Page) =>
  page.evaluate(() => (window as unknown as { __langs: string[] }).__langs);

/** Writes `value` under `key` before the app loads, only when it is absent. */
const seedKey = async (page: Page, key: string, value: string) => {
  await page.addInitScript(
    ({ storageKey, storageValue }) => {
      if (!window.localStorage.getItem(storageKey)) {
        window.localStorage.setItem(storageKey, storageValue);
      }
    },
    { storageKey: key, storageValue: value }
  );
};

test("a first visit asks for the language, then welcomes in French", async ({
  page
}) => {
  await page.goto("/");

  await expect(languageHeading(page)).toBeVisible();
  // Instead of everything else: no topbar, no exam welcome screen.
  await expect(welcomeHeading(page)).toHaveCount(0);
  await expect(page.locator(".app-topbar")).toHaveCount(0);
  // Each language speaks its own language.
  await expect(languageCard(page, "Français")).toHaveAttribute("lang", "fr");
  await expect(languageCard(page, "Français")).toContainText("Anglais, hébreu et cours");
  await expect(languageCard(page, "עברית")).toHaveAttribute("lang", "he");
  await expect(languageCard(page, "עברית")).toHaveAttribute("dir", "rtl");
  await expect(languageCard(page, "עברית")).toContainText("אנגלית, קורסים");
  // No language yet: the document stays French, nothing is stored.
  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBeNull();

  await languageCard(page, "Français").click();

  await expect(welcomeHeading(page)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Que veux-tu réviser ?" })
  ).toBeVisible();
  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBe("fr");
  // The card that held the focus is gone: focus moves to what replaced it,
  // not back to <body>.
  await expect(page.locator("#workspace")).toBeFocused();

  // Remembered: a reload goes straight to the welcome screen.
  await page.reload();
  await expect(welcomeHeading(page)).toBeVisible();
  await expect(languageHeading(page)).toHaveCount(0);
});

test("an invalid ?lang= is ignored and leaves the URL", async ({ page }) => {
  await page.goto("/?lang=en");

  await expect(languageHeading(page)).toBeVisible();
  await expectDocument(page, "fr");
  await expect(page).toHaveURL(/\/$/);
  expect(await stored(page, LOCALE_KEY)).toBeNull();
});

test("an existing tester with only a theme key is French, without being asked", async ({
  page
}) => {
  await seedKey(page, "ajwords.v1.theme", "dark");
  await page.goto("/");

  await expect(welcomeHeading(page)).toBeVisible();
  await expect(languageHeading(page)).toHaveCount(0);
  await expectDocument(page, "fr");
  // Inferred, never written: only an explicit choice or a link writes it.
  expect(await stored(page, LOCALE_KEY)).toBeNull();
});

// A list made in the app: shown in every language. (No bundled list has a
// Hebrew version yet, so in Hebrew every bundled list is hidden —
// e2e/language-lists.spec.ts.)
const LOCAL_LIST_ID = "e2e-local-link";
const LOCAL_LIST_TITLE = "E2E Liste du lien";

test("a ?lang=he link opens in Hebrew, stores it, and leaves the URL", async ({
  page
}) => {
  await seedKey(
    page,
    "worddeck.v1.lists",
    JSON.stringify([
      {
        id: LOCAL_LIST_ID,
        title: LOCAL_LIST_TITLE,
        language: "Anglais / Français",
        items: [
          { id: "w-0", word: "north", translation: "nord" },
          { id: "w-1", word: "south", translation: "sud" }
        ],
        testHistory: []
      }
    ])
  );
  await page.goto(`/?lang=he&list=${LOCAL_LIST_ID}#e2e-hash`);

  await expectDocument(page, "he");
  await expect(
    page.getByRole("heading", { level: 1, name: LOCAL_LIST_TITLE })
  ).toBeVisible();
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  // Right to left, the off-screen skip link must not widen the page.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);

  // `lang` is gone; `list` and the hash are kept.
  await expect
    .poll(() => page.evaluate(() => window.location.search))
    .toBe(`?list=${LOCAL_LIST_ID}`);
  expect(await page.evaluate(() => window.location.hash)).toBe("#e2e-hash");

  // Navigating in the app does not bring it back: the ?list= mirror rewrites
  // the URL from the current one. (The brand button: « Accueil » is hidden
  // below 520px.)
  await press(page, page.locator(".brand-button"));
  await expect(page.locator("#library-title")).toBeVisible();
  expect(await page.evaluate(() => window.location.search)).toBe("");
  await press(
    page,
    page.getByRole("button", { name: new RegExp(`^${LOCAL_LIST_TITLE}`) }).first()
  );
  await expect(
    page.getByRole("heading", { level: 1, name: LOCAL_LIST_TITLE })
  ).toBeVisible();
  expect(await page.evaluate(() => window.location.search)).toBe(`?list=${LOCAL_LIST_ID}`);

  // Stored, so a reload without the link stays in Hebrew.
  await page.goto("/");
  await expectDocument(page, "he");
});

test("a ?lang=he link on a first visit skips the language screen and stores עברית", async ({
  page
}) => {
  // The classmate's first visit: nothing stored at all, so nothing to infer
  // French from — the link alone decides.
  await page.goto("/?lang=he");

  await expectDocument(page, "he");
  await expect(page.locator(".exam-picker")).toBeVisible();
  await expect(languageHeading(page)).toHaveCount(0);
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");

  // Stored: the next visit, without the link, is in Hebrew too.
  await page.goto("/");
  await expectDocument(page, "he");
  await expect(languageHeading(page)).toHaveCount(0);
});

test("a ?lang=he link never overrides a language chosen in the app", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await page.goto("/?lang=he");

  await expect(welcomeHeading(page)).toBeVisible();
  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBe("fr");
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
});

test("the Langue control switches to עברית and back", async ({ page }) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await page.goto("/");
  await expect(welcomeHeading(page)).toBeVisible();

  // On the welcome screen…
  await page
    .locator(".exam-picker")
    .getByRole("button", { name: "Langue", exact: true })
    .click();
  await expect(languageHeading(page)).toBeVisible();
  await expect(languageHeading(page)).toBeFocused();
  // The current language is marked, and the change can be cancelled.
  await expect(languageCard(page, "Français")).toHaveAttribute("aria-current", "true");
  await expect(languageCard(page, "Français")).toContainText("Langue actuelle");
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(welcomeHeading(page)).toBeVisible();
  await expectDocument(page, "fr");

  // …and in the topbar.
  await page
    .locator(".app-topbar")
    .getByRole("button", { name: "Langue", exact: true })
    .click();
  await languageCard(page, "עברית").click();

  await expectDocument(page, "he");
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  // Back where it was (the welcome screen, found by its heading's id, which
  // does not depend on the wording), the control now named in Hebrew.
  await expect(page.locator("#exam-picker-title")).toBeVisible();
  const hebrewControl = page
    .locator(".app-topbar")
    .getByRole("button", { name: "שפה", exact: true });
  await expect(hebrewControl).toBeVisible();

  await press(page, hebrewControl);
  await expect(languageCard(page, "עברית")).toHaveAttribute("aria-current", "true");
  await expect(languageCard(page, "עברית")).toContainText("השפה הנוכחית");
  await expect(page.getByRole("button", { name: "ביטול", exact: true })).toBeVisible();
  await languageCard(page, "Français").click();

  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBe("fr");
  await expect(
    page.locator(".app-topbar").getByRole("button", { name: "Langue", exact: true })
  ).toBeVisible();
});

test("both home screens carry a labelled Langue button", async ({ page }) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await page.goto("/");
  await expect(welcomeHeading(page)).toBeVisible();

  // The welcome screen: at the top of the card, above the question, so a
  // phone shows it without scrolling.
  const onWelcome = page
    .locator(".exam-picker")
    .getByRole("button", { name: "Langue", exact: true });
  await expect(onWelcome).toBeInViewport();
  const question = page.getByRole("heading", { name: "Que veux-tu réviser ?" });
  expect((await onWelcome.boundingBox())!.y).toBeLessThan((await question.boundingBox())!.y);

  // The library — « Accueil » once something is chosen: beside « Changer
  // d'examen », a button with its name, where the topbar has only an icon.
  await page.locator(".exam-choice-amirnet").click();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  const current = page.locator(".exam-current");
  await expect(current.getByRole("button", { name: "Changer d’examen" })).toBeVisible();
  await current.getByRole("button", { name: "Langue", exact: true }).click();
  await expect(languageHeading(page)).toBeVisible();
  await languageCard(page, "עברית").click();
  await expectDocument(page, "he");
  expect(await stored(page, LOCALE_KEY)).toBe("he");

  // In Hebrew the same button, found by its place and never by its wording,
  // leads back.
  await press(page, page.locator(".exam-current .language-button"));
  await languageCard(page, "Français").click();
  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBe("fr");
  await expect(current.getByRole("button", { name: "Langue", exact: true })).toBeVisible();
});

const WORDS: WordPair[] = [
  { word: "nord", translation: "north" },
  { word: "sud", translation: "south" },
  { word: "est", translation: "east" },
  { word: "ouest", translation: "west" }
];

test("changing language with a quiz in progress asks first and keeps the progress", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await seedExamChoice(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await createListWithTerms(page, "E2E Langue", WORDS);

  // One answer recorded, then the quiz is left in progress.
  const answers = answerMapFor(WORDS);
  await startMode(page, "Quiz écrit");
  const prompt = await readPrompt(page);
  await submitWrittenAnswer(page, answers.get(prompt) ?? "");
  await expect(feedback(page)).toContainText("Correct");
  await nextQuestion(page);
  await expect(page.locator(".study-count")).toHaveText("2 / 4");
  // Not available inside an exercise: the exercise topbar holds only the logo.
  await expect(page.getByRole("button", { name: "Langue", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "E2E Langue" })
  ).toBeVisible();
  expect(await stored(page, SESSIONS_KEY)).toContain("written");

  const openLanguageScreen = () =>
    page
      .locator(".app-topbar")
      .getByRole("button", { name: "Langue", exact: true })
      .click();

  // Cancel keeps everything.
  await openLanguageScreen();
  await languageCard(page, "עברית").click();
  const dialog = page.getByRole("dialog", { name: "Changer de langue ?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("repartiront de zéro");
  await dialog.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBe("fr");
  expect(await stored(page, SESSIONS_KEY)).toContain("written");

  // Confirm drops the exercise in progress, not the progress.
  await languageCard(page, "עברית").click();
  await dialog.getByRole("button", { name: "Changer de langue", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectDocument(page, "he");
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  expect(await stored(page, SESSIONS_KEY)).toBeNull();

  await expect(
    page.getByRole("heading", { level: 1, name: "E2E Langue" })
  ).toBeVisible();
  const attempts = await page.evaluate(() => {
    const lists = JSON.parse(window.localStorage.getItem("worddeck.v1.lists") ?? "[]");
    const list = lists.find((candidate: { title: string }) => candidate.title === "E2E Langue");
    return list.items.reduce(
      (total: number, item: { attempts: number }) => total + item.attempts,
      0
    );
  });
  expect(attempts).toBe(1);

  // The quiz starts over — a fresh series, not the one left at « 2 / 4 » —
  // and without the word already answered, which is not due any more.
  // (The page is in Hebrew: the written quiz is the third button of the mode
  // grid — « Me tester », flashcards, written quiz.)
  await press(page, page.locator(".mode-grid > button").nth(2));
  await expect(page.locator(".study-count")).toHaveText("1 / 3");
});

test("a ?lang=he link over an exercise in progress asks before switching", async ({
  page
}) => {
  // An existing French tester (inferred: no locale stored) with a quiz left
  // in progress opens a Hebrew link.
  await seedKey(page, "ajwords.v1.exam", "amirnet");
  await seedKey(
    page,
    SESSIONS_KEY,
    JSON.stringify({
      [`${LIST_ID}:written`]: {
        listId: LIST_ID,
        mode: "written",
        questions: [{ itemId: `${LIST_ID}-term-001`, type: "written" }],
        attempts: [],
        index: 0,
        feedback: null,
        selectedAnswer: "",
        typedAnswer: "",
        updatedAt: "2026-12-13T00:00:00.000Z"
      }
    })
  );
  await recordDocumentLangs(page);
  await page.goto("/?lang=he");

  // Asked in the language in use, which stays until confirmed — from the
  // first paint: the inline script holds the link back too, so the page
  // never flashes Hebrew before the dialog.
  const dialog = page.getByRole("dialog", { name: "Changer de langue ?" });
  await expect(dialog).toBeVisible();
  await expectDocument(page, "fr");
  expect(await documentLangs(page)).toEqual(["fr"]);
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
  await dialog.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectDocument(page, "fr");
  expect(await stored(page, LOCALE_KEY)).toBeNull();
  expect(await stored(page, SESSIONS_KEY)).toContain(LIST_ID);

  await page.goto("/?lang=he");
  await dialog.getByRole("button", { name: "Changer de langue", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectDocument(page, "he");
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  expect(await stored(page, SESSIONS_KEY)).toBeNull();
});

test("an answer checked but not yet « Suivant »-ed is recorded when the language changes", async ({
  page
}) => {
  // A French tester left a written quiz on its verdict (✕ on the feedback
  // panel): the answer is in the session and not on the card yet — « Suivant »
  // is what records it. The dialog promises that progress is kept, so the
  // change of language records it before dropping the series. A mock exam's
  // virtual list maps to the card's own list, as while it runs.
  const missed = `${LIST_ID}-term-001`;
  const known = `${LIST_ID}-term-005`;
  const attempt = (itemId: string, isCorrect: boolean) => ({
    itemId,
    questionType: "written",
    prompt: "prompt",
    correctAnswer: "answer",
    userAnswer: isCorrect ? "answer" : "anwser",
    isCorrect
  });
  const session = (listId: string, mode: string, itemId: string, isCorrect: boolean) => ({
    listId,
    mode,
    questions: [
      { itemId, type: "written" },
      { itemId: `${LIST_ID}-term-009`, type: "written" }
    ],
    attempts: [attempt(itemId, isCorrect)],
    index: 0,
    feedback: attempt(itemId, isCorrect),
    selectedAnswer: "",
    typedAnswer: "",
    updatedAt: "2026-12-13T00:00:00.000Z"
  });
  await seedKey(page, "ajwords.v1.exam", "amirnet");
  await seedKey(
    page,
    SESSIONS_KEY,
    JSON.stringify({
      [`${LIST_ID}:written`]: session(LIST_ID, "written", missed, false),
      "mock:amirnet:blanc-1:exam": session("mock:amirnet:blanc-1", "exam", known, true)
    })
  );
  const progressOf = (itemId: string) =>
    page.evaluate(
      ({ listId, id }) => {
        const lists = JSON.parse(window.localStorage.getItem("worddeck.v1.lists") ?? "[]");
        const item = lists
          .find((candidate: { id: string }) => candidate.id === listId)
          ?.items.find((candidate: { id: string }) => candidate.id === id);
        return item
          ? { attempts: item.attempts, wrongCount: item.wrongCount, box: item.box }
          : null;
      },
      { listId: LIST_ID, id: itemId }
    );

  await page.goto("/?lang=he");
  const dialog = page.getByRole("dialog", { name: "Changer de langue ?" });
  await expect(dialog).toBeVisible();
  // Nothing is recorded while the question is only asked.
  expect(await progressOf(missed)).toBeNull();
  await dialog.getByRole("button", { name: "Changer de langue", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectDocument(page, "he");
  expect(await stored(page, SESSIONS_KEY)).toBeNull();

  await expect.poll(() => progressOf(missed)).toEqual({ attempts: 1, wrongCount: 1, box: 0 });
  await expect.poll(() => progressOf(known)).toEqual({ attempts: 1, wrongCount: 0, box: 1 });
  // Once, not twice: nothing else on the list moved.
  const touched = await page.evaluate((listId) => {
    const lists = JSON.parse(window.localStorage.getItem("worddeck.v1.lists") ?? "[]");
    return lists.find((candidate: { id: string }) => candidate.id === listId)?.items.length;
  }, LIST_ID);
  expect(touched).toBe(2);
});

test("changing language with a paused mock exam asks first", async ({ page }) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await seedExamChoice(page);
  const pausedMock = {
    "mock:amirnet:blanc-1:exam": {
      listId: "mock:amirnet:blanc-1",
      mode: "exam",
      questions: [{ itemId: `${LIST_ID}-term-001`, type: "choice", options: [] }],
      attempts: [],
      index: 0,
      feedback: null,
      selectedAnswer: "",
      typedAnswer: "",
      updatedAt: "2026-12-13T00:00:00.000Z",
      deadline: Date.now() + 3_600_000,
      pausedRemaining: 120_000
    }
  };
  await seedKey(page, SESSIONS_KEY, JSON.stringify(pausedMock));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await expect(page.locator(".mock-exams")).toContainText("En pause");

  const openLanguageScreen = () =>
    page
      .locator(".app-topbar")
      .getByRole("button", { name: "Langue", exact: true })
      .click();
  const dialog = page.getByRole("dialog", { name: "Changer de langue ?" });

  await openLanguageScreen();
  await languageCard(page, "עברית").click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(await stored(page, SESSIONS_KEY)).toContain("mock:amirnet:blanc-1");
  expect(await stored(page, LOCALE_KEY)).toBe("fr");

  await languageCard(page, "עברית").click();
  await dialog.getByRole("button", { name: "Changer de langue", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectDocument(page, "he");
  expect(await stored(page, SESSIONS_KEY)).toBeNull();
});
