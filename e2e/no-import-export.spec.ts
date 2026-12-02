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

  // Accessible names (IconButtons keep theirs when the text label is hidden).
  for (const name of [/import/i, /export/i, /partager/i, /sauvegarde/i]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  }
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  // textContent also covers labels hidden by CSS on narrow screens.
  await expect(page.locator("body")).not.toContainText(
    /Exporter|Importer|Partager|sauvegarde/
  );
});

// A VALID share token, in the exact format the removed feature produced
// ("v1." + base64url(deflate-raw(JSON))). It must be inert.
test("a valid legacy #share= link imports nothing and opens no dialog", async ({
  page
}) => {
  await page.goto("/");
  const token = await page.evaluate(async () => {
    const payload = {
      app: "aj-words",
      version: 1,
      lists: [
        {
          id: "smuggled-list",
          title: "Smuggled deck",
          language: "",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          testHistory: [],
          items: [
            {
              id: "s1",
              word: "intrus",
              translation: "intruder",
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z"
            }
          ]
        }
      ]
    };
    const raw = new TextEncoder().encode(JSON.stringify(payload));
    const stream = new Blob([raw])
      .stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    const b64 = btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    return `v1.${b64}`;
  });

  await page.goto("about:blank");
  await page.goto(`/#share=${token}`);
  await expect(page.locator(".app-shell")).toBeVisible();
  // Give a (removed) async decode + modal time to appear before asserting absence.
  await page.waitForTimeout(1000);

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Smuggled deck");
  const stored = await page.evaluate(
    () => window.localStorage.getItem("worddeck.v1.lists") ?? ""
  );
  expect(stored).not.toContain("Smuggled deck");
});
