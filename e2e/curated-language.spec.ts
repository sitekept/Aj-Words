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
