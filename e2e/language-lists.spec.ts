import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  gotoHome,
  hebrewBundleTitles,
  openAllCourses,
  startMode,
  type WordPair
} from "./helpers";

// The bundled lists in two languages (lib/builtin-catalogue.ts), authoring
// build. Hebrew shows the nine AMIRNET lists and the course lists (cards under
// the same ids as in French, so progress follows the learner from one language
// to the other). The YAEL lists and « Mots ilan Berenstein » — they teach
// Hebrew — have no Hebrew version: in Hebrew they are HIDDEN, for good, and
// must keep their progress (still loaded, merged and saved). A list created in
// the app is always shown.
//
// Starts from an EMPTY storage (like language.spec.ts) and seeds what each
// test needs: a `?lang=` link only decides when no language is stored.
//
// On a page in Hebrew mode, nothing is selected by an interface text: the
// interface of that version is being translated, so its texts move. What the
// tests read there is content (Hebrew titles, card words), structure (classes
// and ids the components own, `html[lang]`), and state (storage, the URL).
// French pages are driven by their French texts, as everywhere in the suite.
test.use({ storageState: { cookies: [], origins: [] } });

const LOCALE_KEY = "ajwords.v1.locale";
const EXAM_KEY = "ajwords.v1.exam";
const UI_KEY = "ajwords.v1.ui";
const LISTS_KEY = "worddeck.v1.lists";

const AMIRNET_ID = "amirnet-mots-01-v2";
const AMIRNET_TITLE_FR = "Amirnet — Mots 1";
const AMIRNET_TITLE_HE = "אמירנט — מילים 1";
const YAEL_ID = "yael-mots-v2";
const YAEL_TITLE = "YAEL — Mots académiques";
const YAEL_OTHER_ID = "yael-verbes-v2";
const YAEL_OTHER_TITLE = "YAEL — Verbes et prépositions";
const LOCAL_TITLE = "E2E Liste locale";

const WORDS: WordPair[] = [
  { word: "nord", translation: "north" },
  { word: "sud", translation: "south" },
  { word: "est", translation: "east" },
  { word: "ouest", translation: "west" }
];

const HEBREW_LETTER = /[֐-׿]/;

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

const stored = (page: Page, key: string) =>
  page.evaluate((storageKey) => window.localStorage.getItem(storageKey), key);

/** The stored overlay of a bundled list (its items' progress), or null. */
const storedOverlay = (page: Page, listId: string) =>
  page.evaluate(
    ({ key, id }) => {
      const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      const lists = Array.isArray(parsed) ? (parsed as Array<{ id: string; items: unknown[] }>) : [];
      return lists.find((list) => list.id === id)?.items ?? null;
    },
    { key: LISTS_KEY, id: listId }
  );

const expectDocument = async (page: Page, lang: "fr" | "he") => {
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
};

const languageCard = (page: Page, name: "Français" | "עברית") =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });

/**
 * Presses a button from the keyboard: what is done in Hebrew does not depend
 * on the layout, nor on the label of the button.
 */
const press = async (page: Page, button: Locator) => {
  await button.focus();
  await page.keyboard.press("Enter");
};

/** The topbar's language control, in either language, then the card. */
const switchLanguage = async (page: Page, to: "Français" | "עברית") => {
  await press(
    page,
    page.locator(".app-topbar").getByRole("button", { name: /^(Langue|שפה)$/ })
  );
  await press(page, languageCard(page, to));
  await expectDocument(page, to === "עברית" ? "he" : "fr");
};

/** The language control of the welcome screen (« Langue » / « שפה »). */
const pickerLanguageControl = (page: Page) =>
  page.locator(".exam-picker-language button");

/** The welcome screen's cards: one per choice the language shows lists for. */
const examChoice = (page: Page, choice: "amirnet" | "yael" | "perso") =>
  page.locator(`.exam-choice-${choice}`);

const listCardTitles = (page: Page) => page.locator(".list-card-main strong");

/** The library shows exactly these lists, in any order. */
const expectLibraryTitles = async (page: Page, titles: string[]) => {
  await expect(page.locator(".list-card")).toHaveCount(titles.length);
  expect((await listCardTitles(page).allTextContents()).sort()).toEqual([...titles].sort());
};

/** A list is open (`h1`), whatever the language of its title. */
const detailTitle = (page: Page) => page.locator("#detail-title");

/** The rows of the open list that show some progress (not « new »). */
const progressedRows = (page: Page) =>
  page.locator(".word-row:has(.status-badge:not(.status-new))");

const rowWord = (row: Locator) => row.locator(".word-side strong").first();
const rowTranslation = (row: Locator) => row.locator(".word-side").nth(1);

/** One flashcard marked « Acquis » on the open list, then out of the exercise. */
const masterOneCardInFrench = async (page: Page) => {
  await startMode(page, "Cartes mémo");
  await page.getByRole("button", { name: "Acquis" }).click();
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await expect(progressedRows(page)).toHaveCount(1);
};

/**
 * Same, in Hebrew: by structure. The flashcards button is the second of the
 * mode grid, « Acquis » the last of the deck's actions, the ✕ `.study-exit`.
 */
const masterOneCardInHebrew = async (page: Page) => {
  await press(page, page.locator(".mode-grid > button").nth(1));
  await expect(page.locator(".flashcard-stage")).toBeVisible();
  await press(page, page.locator(".flashcard-actions > button").last());
  await press(page, page.locator(".study-exit"));
  await expect(page.locator(".mode-grid")).toBeVisible();
};

test("progress follows a bundled list from French to עברית and back, and a save in Hebrew keeps a hidden list's", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "fr");

  // French, a YAEL list (hidden in Hebrew): one flashcard writes a real SRS box.
  await page.goto(`/?list=${YAEL_ID}`);
  await expect(detailTitle(page)).toHaveText(YAEL_TITLE);
  await masterOneCardInFrench(page);
  await expect.poll(async () => (await storedOverlay(page, YAEL_ID))?.length).toBe(1);
  const yaelOverlay = await storedOverlay(page, YAEL_ID);

  // French, an AMIRNET list (shown in Hebrew): same, on the first card.
  await page.goto(`/?list=${AMIRNET_ID}`);
  await expect(detailTitle(page)).toHaveText(AMIRNET_TITLE_FR);
  const wordCount = await page.locator(".word-row").count();
  expect(wordCount).toBeGreaterThan(1);
  await masterOneCardInFrench(page);
  await expect.poll(async () => (await storedOverlay(page, AMIRNET_ID))?.length).toBe(1);
  const frenchOverlay = await storedOverlay(page, AMIRNET_ID);
  const frenchRow = progressedRows(page).first();
  const progressedWord = (await rowWord(frenchRow).innerText()).trim();
  await expect(rowTranslation(frenchRow)).not.toHaveText(HEBREW_LETTER);

  // עברית: the open AMIRNET list has a Hebrew version, so it stays open — the
  // same cards, the same card with its progress, its answer now in Hebrew.
  await switchLanguage(page, "עברית");
  await expect(detailTitle(page)).toHaveText(AMIRNET_TITLE_HE);
  await expect(page.locator(".word-row")).toHaveCount(wordCount);
  await expect(progressedRows(page)).toHaveCount(1);
  await expect(rowWord(progressedRows(page))).toHaveText(progressedWord);
  await expect(rowTranslation(progressedRows(page))).toHaveText(HEBREW_LETTER);
  expect(await storedOverlay(page, AMIRNET_ID)).toEqual(frenchOverlay);
  expect(await storedOverlay(page, YAEL_ID)).toEqual(yaelOverlay);
  expect(await stored(page, EXAM_KEY)).toBe("amirnet");

  // A save while in Hebrew: the next card (the deck resumes where French left
  // it) is marked « Acquis ». The YAEL list, hidden in Hebrew but loaded, goes
  // through that save untouched, and so does the progress made in French.
  await masterOneCardInHebrew(page);
  await expect.poll(async () => (await storedOverlay(page, AMIRNET_ID))?.length).toBe(2);
  const bothOverlay = await storedOverlay(page, AMIRNET_ID);
  expect(bothOverlay).toEqual(expect.arrayContaining(frenchOverlay ?? []));
  await expect(progressedRows(page)).toHaveCount(2);
  expect(await storedOverlay(page, YAEL_ID)).toEqual(yaelOverlay);

  // A reload in Hebrew (a load + the saves that follow) keeps both too.
  await page.reload();
  await expectDocument(page, "he");
  await expect(detailTitle(page)).toHaveText(AMIRNET_TITLE_HE);
  await expect(progressedRows(page)).toHaveCount(2);
  expect(await storedOverlay(page, AMIRNET_ID)).toEqual(bothOverlay);
  expect(await storedOverlay(page, YAEL_ID)).toEqual(yaelOverlay);

  // Back to French: the card marked in Hebrew is « acquis » here too, the one
  // marked in French still is, and the YAEL list has not moved.
  await switchLanguage(page, "Français");
  await expect(detailTitle(page)).toHaveText(AMIRNET_TITLE_FR);
  await expect(page.locator(".word-row")).toHaveCount(wordCount);
  await expect(progressedRows(page)).toHaveCount(2);
  await expect(rowWord(progressedRows(page).first())).toHaveText(progressedWord);
  expect(await storedOverlay(page, AMIRNET_ID)).toEqual(bothOverlay);
  expect(await storedOverlay(page, YAEL_ID)).toEqual(yaelOverlay);
  expect(await stored(page, EXAM_KEY)).toBe("amirnet");
});

test("a ?lang=he link to a YAEL list neither opens it nor rewrites the exam choice", async ({
  page
}) => {
  await seedKey(page, EXAM_KEY, "amirnet");
  await page.goto(`/?lang=he&list=${YAEL_ID}`);

  await expectDocument(page, "he");
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  // Read from the bundle, so fixed here: a list lost from it would otherwise
  // shrink the screen and the expectation together.
  expect(hebrewBundleTitles().amirnet).toHaveLength(9);
  // Not opened, not « loading » forever: the choice made is AMIRNET, and
  // Hebrew shows its library — nine lists, no YAEL one.
  await expectLibraryTitles(page, hebrewBundleTitles().amirnet);
  await expect(page.locator(".exam-picker")).toHaveCount(0);
  await expect(detailTitle(page)).toHaveCount(0);
  await expect(page.locator("#list-loading-title")).toHaveCount(0);
  // The stored choice is not rewritten to `yael`, the list not remembered,
  // and the link leaves the URL.
  expect(await stored(page, EXAM_KEY)).toBe("amirnet");
  expect(await stored(page, UI_KEY)).toBeNull();
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
});

test("in Hebrew, a link to a hidden list leaves the remembered list for French", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "he");
  await seedKey(page, EXAM_KEY, "amirnet");
  // The remembered list is another YAEL list: hidden in Hebrew too.
  await seedKey(page, UI_KEY, JSON.stringify({ selectedListId: YAEL_OTHER_ID }));
  await page.goto(`/?list=${YAEL_ID}`);

  await expectDocument(page, "he");
  await expectLibraryTitles(page, hebrewBundleTitles().amirnet);
  await expect(detailTitle(page)).toHaveCount(0);
  await expect(page.locator("#list-loading-title")).toHaveCount(0);
  // The link leaves the URL; neither the choice nor the remembered list (also
  // hidden in Hebrew, still there in French) is rewritten.
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
  expect(await stored(page, EXAM_KEY)).toBe("amirnet");
  expect(JSON.parse((await stored(page, UI_KEY)) ?? "null")).toEqual({
    selectedListId: YAEL_OTHER_ID
  });

  // Back in French, the next visit opens it.
  await switchLanguage(page, "Français");
  await page.goto("/");
  await expect(detailTitle(page)).toHaveText(YAEL_OTHER_TITLE);
});

test("switching to עברית under an open list it hides keeps it remembered for French", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await seedKey(page, EXAM_KEY, "yael");
  await gotoHome(page);
  // Opened from the library, which is what remembers a list (a `?list=` link
  // alone lives in the URL only).
  await press(
    page,
    page.getByRole("button", { name: new RegExp(`^${YAEL_TITLE}\\b`) }).first()
  );
  await expect(detailTitle(page)).toHaveText(YAEL_TITLE);
  expect(JSON.parse((await stored(page, UI_KEY)) ?? "null")).toEqual({ selectedListId: YAEL_ID });

  // The list closes (no Hebrew version) and leaves the URL — but it is still
  // the list to come back to. The YAEL choice is not shown in Hebrew either,
  // so the welcome screen asks again, with the choices Hebrew has.
  await switchLanguage(page, "עברית");
  await expect(detailTitle(page)).toHaveCount(0);
  await expect(page.locator(".exam-picker")).toBeVisible();
  await expect(examChoice(page, "amirnet")).toBeVisible();
  await expect(examChoice(page, "yael")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
  expect(JSON.parse((await stored(page, UI_KEY)) ?? "null")).toEqual({ selectedListId: YAEL_ID });
  expect(await stored(page, EXAM_KEY)).toBe("yael");

  await press(page, pickerLanguageControl(page));
  await press(page, languageCard(page, "Français"));
  await expectDocument(page, "fr");
  await page.goto("/");
  await expect(detailTitle(page)).toHaveText(YAEL_TITLE);
});

test("a stored « yael » choice in Hebrew lands on the welcome screen, and returns in French", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "he");
  await seedKey(page, EXAM_KEY, "yael");
  await page.goto("/");

  await expectDocument(page, "he");
  // The welcome screen, not the library: Hebrew shows nothing of YAEL. It
  // offers what Hebrew has — AMIRNET and the courses — and is never empty.
  await expect(page.locator(".exam-picker")).toBeVisible();
  await expect(page.locator(".library")).toHaveCount(0);
  await expect(page.locator(".exam-picker-empty")).toHaveCount(0);
  await expect(page.locator(".exam-choice")).toHaveCount(2);
  await expect(examChoice(page, "amirnet")).toBeVisible();
  await expect(examChoice(page, "perso")).toBeVisible();
  await expect(examChoice(page, "yael")).toHaveCount(0);
  // The courses of the Hebrew lists are named on the card — not the one of a
  // list Hebrew hides (« Mots ilan Berenstein »).
  const courses = page.locator("#exam-choice-perso-meta");
  for (const course of ["יסודות החשבונאות א'", "מבוא לכלכלה מיקרו", "סטטיסטיקה תיאורית", "אקסל"]) {
    await expect(courses).toContainText(course);
  }
  await expect(courses).not.toContainText("mechina");
  // Kept: Hebrew shows nothing of it, French still does.
  expect(await stored(page, EXAM_KEY)).toBe("yael");

  await press(page, pickerLanguageControl(page));
  await press(page, languageCard(page, "Français"));
  await expectDocument(page, "fr");
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^YAEL — Connecteurs \(מילות קישור\)/ })
  ).toBeVisible();
});

test("in Hebrew, a list made in the app is shown among the course lists", async ({ page }) => {
  await seedKey(page, LOCALE_KEY, "he");
  await seedKey(
    page,
    LISTS_KEY,
    JSON.stringify([
      {
        id: "e2e-local-he",
        title: LOCAL_TITLE,
        language: "Anglais / Français",
        items: WORDS.map((pair, index) => ({ id: `w-${index}`, ...pair })),
        testHistory: []
      }
    ])
  );
  await page.goto("/");

  // No choice made yet: the welcome screen offers AMIRNET and the personal
  // lists (the one made in the app is among them), never YAEL.
  await expect(page.locator(".exam-picker")).toBeVisible();
  await expect(page.locator(".exam-picker-empty")).toHaveCount(0);
  await expect(page.locator(".exam-choice")).toHaveCount(2);
  await expect(examChoice(page, "amirnet")).toBeVisible();
  await expect(examChoice(page, "yael")).toHaveCount(0);
  await press(page, examChoice(page, "perso"));
  await openAllCourses(page);

  // The 28 course lists in Hebrew and the list made in the app: nothing else
  // — no French title, none of the lists Hebrew hides.
  const bundled = hebrewBundleTitles().personal;
  expect(bundled).toHaveLength(28);
  await expectLibraryTitles(page, [...bundled, LOCAL_TITLE]);
  // Grouped by course: the four Hebrew courses, then the lists without one.
  await expect(page.locator(".library-course-title")).toHaveCount(5);
  for (const course of ["יסודות החשבונאות א'", "מבוא לכלכלה מיקרו", "סטטיסטיקה תיאורית", "אקסל"]) {
    await expect(page.locator(".library-course-title", { hasText: course })).toHaveCount(1);
  }
  // No mock exam without a bundled exam list.
  await expect(page.locator(".mock-exams")).toHaveCount(0);

  // The list made in the app opens.
  await press(page, page.locator(".list-card-main", { hasText: LOCAL_TITLE }));
  await expect(detailTitle(page)).toHaveText(LOCAL_TITLE);
});
