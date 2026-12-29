import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

// The service worker only registers on production builds (localhost counts as
// a registrable host), which is why the suite runs against `npm run start`.
test("production service worker serves the app shell offline", async ({
  context,
  page
}) => {
  await gotoHome(page);

  // Registration happens on window load; wait for the worker to activate.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return Boolean(registration.active);
  });

  // From the very first visit, the kept page has every script and style it
  // loads beside it: without them it would open on a loading screen for good.
  expect(
    await page.evaluate(async () => {
      const files = [
        ...document.querySelectorAll<HTMLScriptElement>("script[src]"),
        ...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
      ].map((node) => ("src" in node ? node.src : node.href));
      const kept = await Promise.all(files.map((file) => caches.match(file)));
      return { some: files.length > 0, missing: files.filter((_, index) => !kept[index]) };
    })
  ).toEqual({ some: true, missing: [] });

  // Storage persistence API is exposed (the store requests it on hydrate).
  expect(
    await page.evaluate(() => navigator.storage?.persisted?.() !== undefined)
  ).toBe(true);

  // Reload once so the now-controlling worker caches the shell and assets.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();

  // An aj-words cache exists and holds the navigation shell.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const keys = await caches.keys();
          const name = keys.find((key) => key.startsWith("aj-words"));
          if (!name) {
            return false;
          }
          const cache = await caches.open(name);
          return Boolean(await cache.match("/"));
        }),
      { timeout: 15_000 }
    )
    .toBe(true);

  // Go offline: the cached shell still renders and lists still open.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();

  // A bundled curated list is always present on a fresh install (the
  // deletable demo only seeds when the bundle is empty — lib/vocabulary-storage.ts
  // `seedLists`). Anchored regex: the card button's accessible name starts with
  // the title, while the per-list "Modifier ..."/"Supprimer ..." icon buttons do
  // not.
  const bundledTitle = "Amirnet — Mots 1";
  await page.getByRole("button", { name: new RegExp(`^${bundledTitle}`) }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: bundledTitle })
  ).toBeVisible();
});
