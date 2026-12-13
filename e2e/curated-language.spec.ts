import { expect, test, type Page } from "@playwright/test";

// The language (lib/locale.ts) in the curated-library build, what beta testers
// get: e2e/language.spec.ts covers the authoring build, this one runs in the
// `E2E_CURATED=1` pass (playwright.config.ts CURATED_SPEC). It starts from an
// EMPTY storage, like language.spec.ts.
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
  await expect(welcomeHeading(page)).toBeVisible();
});

test("in Hebrew, with no bundled list in Hebrew yet, the welcome screen says so plainly", async ({
  page
}) => {
  // A tester who had chosen AMIRNET, with a local list left by an earlier
  // build (out of sight in this build, in either language).
  await page.addInitScript(() => {
    if (!window.localStorage.getItem("ajwords.v1.locale")) {
      window.localStorage.setItem("ajwords.v1.locale", "he");
      window.localStorage.setItem("ajwords.v1.exam", "amirnet");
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

  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(welcomeHeading(page)).toBeVisible();
  const empty = page.locator(".exam-picker-empty");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("אין עדיין מה לתרגל");
  await expect(empty).toContainText("עדיין אין רשימות זמינות בשפה הזו");
  // No card, no list, no creation path, no endless loading.
  await expect(page.locator(".exam-choice")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Créer une liste/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Nouvelle liste/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Chargement de la liste" })).toHaveCount(0);
  // The way out: the language control.
  await expect(
    page.locator(".exam-picker").getByRole("button", { name: "שפה", exact: true })
  ).toBeVisible();
  // Nothing was rewritten.
  expect(await stored(page, "ajwords.v1.exam")).toBe("amirnet");
});
