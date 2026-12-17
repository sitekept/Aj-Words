import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  hebrewBundleTitles,
  openAllCourses
} from "./helpers";

// The language (lib/locale.ts) in the curated-library build, what beta testers
// get: e2e/language.spec.ts covers the authoring build, this one runs in the
// `E2E_CURATED=1` pass (playwright.config.ts CURATED_SPEC). It starts from an
// EMPTY storage, like language.spec.ts.
//
// In Hebrew the bundle shows the AMIRNET lists and the course lists (YAEL and
// « Mots ilan Berenstein » have no Hebrew version, so Hebrew hides them). On a
// page in Hebrew mode nothing is selected by an interface text — that
// interface is being translated, its texts move: the tests read content
// (Hebrew titles and course names), structure (classes, ids, the lucide icons
// of the creation and edit buttons) and storage.
test.use({ storageState: { cookies: [], origins: [] } });

const LOCALE_KEY = "ajwords.v1.locale";

const languageHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Choisis ta langue · בחרו שפה" });

const languageCard = (page: Page, name: "Français" | "עברית") =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });

const welcomeHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Bienvenue" });

const stored = (page: Page, key: string) =>
  page.evaluate((storageKey) => window.localStorage.getItem(storageKey), key);

const COURSES = ["יסודות החשבונאות א'", "מבוא לכלכלה מיקרו", "סטטיסטיקה תיאורית", "אקסל"];

const examChoice = (page: Page, choice: "amirnet" | "yael" | "perso") =>
  page.locator(`.exam-choice-${choice}`);

const press = async (page: Page, button: Locator) => {
  await button.focus();
  await page.keyboard.press("Enter");
};

/** The library shows exactly these lists, in any order. */
const expectLibraryTitles = async (page: Page, titles: string[]) => {
  await expect(page.locator(".list-card")).toHaveCount(titles.length);
  expect((await page.locator(".list-card-main strong").allTextContents()).sort()).toEqual(
    [...titles].sort()
  );
};

test("a first visit asks for the language, then welcomes without a creation path", async ({
  page
}) => {
  await page.goto("/");

  await expect(languageHeading(page)).toBeVisible();
  await expect(page.locator(".app-topbar")).toHaveCount(0);
  await languageCard(page, "Français").click();

  await expect(welcomeHeading(page)).toBeVisible();
  expect(await stored(page, LOCALE_KEY)).toBe("fr");
  await expect(page.getByRole("button", { name: /Créer une liste/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Nouvelle liste/ })).toHaveCount(0);

  // The « Langue » control reopens the screen and switches language.
  await page
    .locator(".exam-picker")
    .getByRole("button", { name: "Langue", exact: true })
    .click();
  await expect(languageHeading(page)).toBeVisible();
  await languageCard(page, "עברית").click();

  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", "he");
  await expect(html).toHaveAttribute("dir", "rtl");
  expect(await stored(page, LOCALE_KEY)).toBe("he");
  // The welcome screen again, in Hebrew: found by its heading's id.
  await expect(page.locator("#exam-picker-title")).toBeVisible();
});

test("in Hebrew, a beta tester is offered AMIRNET and the courses, never YAEL, and cannot create or edit a list", async ({
  page
}) => {
  // A tester who has just chosen Hebrew, with a local list left by an earlier
  // build (out of sight in this build, in either language). No exam is chosen
  // yet, so the welcome screen asks.
  await page.addInitScript(() => {
    if (!window.localStorage.getItem("ajwords.v1.locale")) {
      window.localStorage.setItem("ajwords.v1.locale", "he");
      window.localStorage.setItem(
        "worddeck.v1.lists",
        JSON.stringify([
          {
            id: "e2e-old-local",
            title: "E2E Ancienne liste",
            language: "Anglais / Français",
            items: [{ id: "w-0", word: "north", translation: "nord" }],
            testHistory: []
          }
        ])
      );
    }
  });
  await page.goto("/");

  // Nothing here creates or edits a list: no « new list » button in the
  // topbar, none in the welcome panel, no edit or delete on a list card.
  const noWayToCreateOrEdit = async () => {
    await expect(page.locator(".topbar-new-list")).toHaveCount(0);
    await expect(page.locator(".welcome-actions button")).toHaveCount(0);
    await expect(page.locator(".list-card .inline-actions")).toHaveCount(0);
    await expect(page.locator("svg.lucide-plus, svg.lucide-pencil, svg.lucide-trash-2")).toHaveCount(0);
  };

  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  // The welcome screen: AMIRNET and the courses — not YAEL, not an empty
  // room, not endless loading.
  await expect(page.locator(".exam-picker")).toBeVisible();
  await expect(page.locator(".exam-picker-empty")).toHaveCount(0);
  await expect(page.locator("#list-loading-title")).toHaveCount(0);
  await expect(page.locator(".exam-choice")).toHaveCount(2);
  await expect(examChoice(page, "amirnet")).toBeVisible();
  await expect(examChoice(page, "perso")).toBeVisible();
  await expect(examChoice(page, "yael")).toHaveCount(0);
  // The courses of the Hebrew lists are named on the card; the one of a list
  // Hebrew hides (« Mots ilan Berenstein ») is not.
  const courses = page.locator("#exam-choice-perso-meta");
  for (const course of COURSES) {
    await expect(courses).toContainText(course);
  }
  await expect(courses).not.toContainText("mechina");
  await noWayToCreateOrEdit();
  // Nothing was rewritten: no choice is made until the tester makes it.
  expect(await stored(page, "ajwords.v1.exam")).toBeNull();

  // AMIRNET: its nine lists in Hebrew, no French title, no YAEL list, no
  // creation, no edit. Pressed from the keyboard: what is done in Hebrew does
  // not depend on the layout.
  await press(page, examChoice(page, "amirnet"));
  expect(hebrewBundleTitles().amirnet).toHaveLength(9);
  await expectLibraryTitles(page, hebrewBundleTitles().amirnet);
  await noWayToCreateOrEdit();
  expect(await stored(page, "ajwords.v1.exam")).toBe("amirnet");

  // The courses: the 28 lists in Hebrew; the local list of the earlier build
  // and the list Hebrew hides stay out of sight.
  // « Changer d'examen »: the box's other button is « Langue ».
  await press(page, page.locator(".exam-current button:not(.language-button)"));
  await press(page, examChoice(page, "perso"));
  await openAllCourses(page);
  const personal = hebrewBundleTitles().personal;
  expect(personal).toHaveLength(28);
  await expectLibraryTitles(page, personal);
  await noWayToCreateOrEdit();
  expect(await stored(page, "ajwords.v1.exam")).toBe("perso");
});
