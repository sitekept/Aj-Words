import { expect, test } from "@playwright/test";
import { createListWithTerms, gotoHome } from "./helpers";

// The maintainer alone manages the lists: no user-facing import, export or
// share path exists in the authoring build either (the curated build is
// covered by curated-library.spec.ts). Asserted by action, not by one label.
test("authoring build has no import, export or share path", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "Closed deck", [
    { word: "un", translation: "one" },
    { word: "deux", translation: "two" }
  ]);

  for (const name of [/import/i, /export/i, /partager/i, /sauvegarde/i]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  }
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});

test("a #share= fragment opens no import dialog", async ({ page }) => {
  await page.goto("/#share=anything");
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/partagé|lien de partage/i)).toHaveCount(0);
});
