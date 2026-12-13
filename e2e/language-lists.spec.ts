import { expect, test, type Locator, type Page } from "@playwright/test";
import { createListWithTerms, gotoHome, startMode, type WordPair } from "./helpers";

// The bundled lists in two languages (lib/builtin-catalogue.ts), authoring
// build. No bundled list has a Hebrew version yet, so in Hebrew every bundled
// list is HIDDEN — and must keep its progress: it stays loaded, merged and
// saved. A list created in the app is always shown.
//
// Starts from an EMPTY storage (like language.spec.ts) and seeds what each
// test needs: a `?lang=` link only decides when no language is stored.
test.use({ storageState: { cookies: [], origins: [] } });

const LOCALE_KEY = "ajwords.v1.locale";
const EXAM_KEY = "ajwords.v1.exam";
const UI_KEY = "ajwords.v1.ui";
const LISTS_KEY = "worddeck.v1.lists";
const BUNDLED_ID = "amirnet-mots-01-v2";
const BUNDLED_TITLE = "Amirnet — Mots 1";
const YAEL_ID = "yael-mots-v2";

const WORDS: WordPair[] = [
  { word: "nord", translation: "north" },
  { word: "sud", translation: "south" },
  { word: "est", translation: "east" },
  { word: "ouest", translation: "west" }
];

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

const welcomeHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Bienvenue" });

const languageCard = (page: Page, name: "Français" | "עברית") =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });

/**
 * Presses a button from the keyboard: what is done in Hebrew does not depend
 * on the right-to-left layout (being written in app/globals.css meanwhile).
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

const emptyWelcome = (page: Page) => page.locator(".exam-picker-empty");

test("progress on a bundled list survives French → עברית → French, with a save in Hebrew", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await gotoHome(page);
  // A list made in the app: shown in both languages, to save from in Hebrew.
  await createListWithTerms(page, "E2E Deux langues", WORDS);

  // French: one flashcard on the bundled list writes a real SRS box.
  await page.goto(`/?list=${BUNDLED_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toBeVisible();
  await startMode(page, "Cartes mémo");
  await page.getByRole("button", { name: "Acquis" }).click();
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await expect(page.locator(".status-badge:not(.status-new)").first()).toBeVisible();
  const frenchOverlay = await storedOverlay(page, BUNDLED_ID);
  expect(frenchOverlay).toHaveLength(1);

  // עברית: the open bundled list has no Hebrew version, so it closes — and
  // the AMIRNET choice too: the welcome screen offers what Hebrew shows.
  await switchLanguage(page, "עברית");
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toHaveCount(0);
  await expect(welcomeHeading(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^AMIRNET\b/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^YAEL\b/ })).toHaveCount(0);
  expect(await stored(page, EXAM_KEY)).toBe("amirnet");
  expect(await storedOverlay(page, BUNDLED_ID)).toEqual(frenchOverlay);

  // A save while in Hebrew: progress on the list made in the app.
  await press(page, page.getByRole("button", { name: /^Listes personnalisées\b/ }));
  await press(page, page.getByRole("button", { name: /^E2E Deux langues/ }).first());
  await expect(page.getByRole("heading", { level: 1, name: "E2E Deux langues" })).toBeVisible();
  await press(page, page.getByRole("button", { name: "Cartes mémo", exact: true }));
  await press(page, page.getByRole("button", { name: "Acquis" }));
  await press(page, page.getByRole("button", { name: "Quitter l'exercice", exact: true }));
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const lists = JSON.parse(window.localStorage.getItem(key) ?? "[]") as Array<{
          title: string;
          items: Array<{ box: number }>;
        }>;
        const local = lists.find((list) => list.title === "E2E Deux langues");
        return local?.items.filter((item) => item.box > 0).length ?? 0;
      }, LISTS_KEY)
    )
    .toBe(1);
  // The hidden bundled list's progress went through that save untouched.
  expect(await storedOverlay(page, BUNDLED_ID)).toEqual(frenchOverlay);

  // A reload in Hebrew (a load + the saves that follow) keeps it too.
  await page.reload();
  await expectDocument(page, "he");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Deux langues" })).toBeVisible();
  expect(await storedOverlay(page, BUNDLED_ID)).toEqual(frenchOverlay);

  // Back to French: the progress is in storage and on screen.
  await switchLanguage(page, "Français");
  expect(await storedOverlay(page, BUNDLED_ID)).toEqual(frenchOverlay);
  await page.goto(`/?list=${BUNDLED_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toBeVisible();
  await expect(page.locator(".status-badge:not(.status-new)").first()).toBeVisible();
  expect(await storedOverlay(page, BUNDLED_ID)).toEqual(frenchOverlay);
});

test("a ?lang=he link to a YAEL list neither opens it nor rewrites the exam choice", async ({
  page
}) => {
  await seedKey(page, EXAM_KEY, "amirnet");
  await page.goto(`/?lang=he&list=${YAEL_ID}`);

  await expectDocument(page, "he");
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  // Not opened, not « loading » forever: the welcome screen, which says that
  // nothing is shown in Hebrew yet.
  await expect(welcomeHeading(page)).toBeVisible();
  await expect(emptyWelcome(page)).toContainText("אין עדיין מה לתרגל");
  await expect(page.getByRole("heading", { name: "Chargement de la liste" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /YAEL/ })).toHaveCount(0);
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
  await seedKey(page, UI_KEY, JSON.stringify({ selectedListId: BUNDLED_ID }));
  await page.goto(`/?list=${YAEL_ID}`);

  await expectDocument(page, "he");
  await expect(welcomeHeading(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /YAEL/ })).toHaveCount(0);
  // The link leaves the URL; neither the choice nor the remembered list (also
  // hidden in Hebrew, still there in French) is rewritten.
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
  expect(await stored(page, EXAM_KEY)).toBe("amirnet");
  expect(JSON.parse((await stored(page, UI_KEY)) ?? "null")).toEqual({ selectedListId: BUNDLED_ID });

  // Back in French, the next visit opens it.
  await press(
    page,
    page.locator(".exam-picker").getByRole("button", { name: "שפה", exact: true })
  );
  await press(page, languageCard(page, "Français"));
  await expectDocument(page, "fr");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toBeVisible();
});

test("switching to עברית under an open list it hides keeps it remembered for French", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "fr");
  await gotoHome(page);
  // Opened from the library, which is what remembers a list (a `?list=` link
  // alone lives in the URL only).
  await press(
    page,
    page.getByRole("button", { name: new RegExp(`^${BUNDLED_TITLE}\\b`) }).first()
  );
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toBeVisible();
  expect(JSON.parse((await stored(page, UI_KEY)) ?? "null")).toEqual({ selectedListId: BUNDLED_ID });

  // The list closes (no Hebrew version) and leaves the URL — but it is still
  // the list to come back to.
  await switchLanguage(page, "עברית");
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toHaveCount(0);
  await expect(welcomeHeading(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("");
  expect(JSON.parse((await stored(page, UI_KEY)) ?? "null")).toEqual({ selectedListId: BUNDLED_ID });

  await press(
    page,
    page.locator(".exam-picker").getByRole("button", { name: "שפה", exact: true })
  );
  await press(page, languageCard(page, "Français"));
  await expectDocument(page, "fr");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toBeVisible();
});

test("a stored « yael » choice in Hebrew lands on the welcome screen, and returns in French", async ({
  page
}) => {
  await seedKey(page, LOCALE_KEY, "he");
  await seedKey(page, EXAM_KEY, "yael");
  await page.goto("/");

  await expectDocument(page, "he");
  await expect(welcomeHeading(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toHaveCount(0);
  await expect(emptyWelcome(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^YAEL\b/ })).toHaveCount(0);
  // Kept: Hebrew shows nothing of it, French still does.
  expect(await stored(page, EXAM_KEY)).toBe("yael");

  await press(
    page,
    page.locator(".exam-picker").getByRole("button", { name: "שפה", exact: true })
  );
  await press(page, languageCard(page, "Français"));
  await expectDocument(page, "fr");
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^YAEL — Connecteurs \(מילות קישור\)/ })
  ).toBeVisible();
});

test("in Hebrew, a list made in the app is shown and its choice offered", async ({ page }) => {
  await seedKey(page, LOCALE_KEY, "he");
  await seedKey(page, EXAM_KEY, "amirnet");
  await seedKey(
    page,
    LISTS_KEY,
    JSON.stringify([
      {
        id: "e2e-local-he",
        title: "E2E Liste locale",
        language: "Anglais / Français",
        items: WORDS.map((pair, index) => ({ id: `w-${index}`, ...pair })),
        testHistory: []
      }
    ])
  );
  await page.goto("/");

  await expect(welcomeHeading(page)).toBeVisible();
  await expect(emptyWelcome(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^AMIRNET\b/ })).toHaveCount(0);
  const personal = page.getByRole("button", { name: /^Listes personnalisées\b/ });
  await expect(personal).toBeVisible();
  // Only the list made in the app: none of the 29 bundled personal lists.
  await expect(personal).toContainText("1 liste");
  await press(page, personal);
  await expect(page.getByRole("button", { name: /^E2E Liste locale/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Compta —/ })).toHaveCount(0);
  // No mock exam without a bundled exam list.
  await expect(page.locator(".mock-exams")).toHaveCount(0);
});
