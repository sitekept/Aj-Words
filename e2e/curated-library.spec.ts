import { expect, test } from "@playwright/test";
import {
  gotoHome,
  openAllCourses,
  quizPrompt,
  startMode
} from "./helpers";

// The curated-library build (NEXT_PUBLIC_CURATED_LIBRARY=1) is what beta testers
// actually get: the lists ship in the bundle and every path that would add,
// change or remove list content is gone. These specs run against their own
// production server — see the second `webServer` in playwright.config.ts.
//
// The other spec files cover the authoring build, where that UI is present.

// One specific bundled list stands in for the whole library in the study-flow
// assertions; the first test checks the library as a whole.
const BUNDLED_TITLE = "Amirnet — Mots 1";
const BUNDLED_ID = "amirnet-mots-01-v2";

/** The bundled list's card in the library, by its anchored accessible name. */
const bundledCard = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: new RegExp(`^${BUNDLED_TITLE}`) });

const openBundledList = async (page: import("@playwright/test").Page) => {
  await bundledCard(page).click();
  await expect(
    page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })
  ).toBeVisible();
};

/**
 * A card that is no longer untouched. One "Acquis" swipe advances the Leitner
 * box by one, which is "En cours" — mastery takes several, so asserting on the
 * mastered badge would be asserting the wrong thing.
 */
const advancedBadge = (page: import("@playwright/test").Page) =>
  page.locator(".status-badge:not(.status-new)").first();

/** Progress the store holds for the bundled list, read straight from storage. */
const bundledProgress = (page: import("@playwright/test").Page) =>
  page.evaluate((listId) => {
    const raw = window.localStorage.getItem("worddeck.v1.lists");
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const lists = Array.isArray(parsed) ? parsed : [];
    const match = (
      lists as Array<{ id?: string; items?: Array<{ box?: number }> }>
    ).find((list) => list.id === listId);
    return {
      stored: Boolean(match),
      advanced: (match?.items ?? []).filter((item) => (item.box ?? 0) > 0).length
    };
  }, BUNDLED_ID);

test("a first visit asks for the exam, and offers nothing to create", async ({
  page
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "Bienvenue" })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^AMIRNET\b/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^YAEL\b/ })).toBeVisible();
  // The personal (course) lists are the menu's third choice.
  await expect(
    page.getByRole("button", { name: /^Listes personnalisées\b/ })
  ).toBeVisible();
  // The welcome screen is a new path to the library: it must not become a new
  // path to creating content (see the « Créer une liste » leak below).
  for (const name of ["Nouvelle liste", "Créer une liste", "Nouvelle"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }

  await page.getByRole("button", { name: /^YAEL\b/ }).click();
  await expect(
    page.getByRole("button", { name: /^YAEL — Connecteurs \(מילות קישור\)/ })
  ).toBeVisible();
  await expect(bundledCard(page)).toHaveCount(0);
});

test("the library ships its lists and nothing can change them", async ({
  page
}) => {
  await gotoHome(page);

  // The bundled lists are there to study: the chosen exam's (gotoHome picks
  // AMIRNET), by kind of exercise (lib/list-sections.ts labels). The personal
  // lists are a choice of their own.
  await expect(page.locator(".library-section-title")).toHaveText([
    "Mots",
    "Connecteurs",
    "Phrases à compléter",
    "Reformulation"
  ]);
  await expect(bundledCard(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Amirnet — Phrases à compléter 1/ })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^YAEL — Connecteurs \(מילות קישור\)/ })
  ).toHaveCount(0);
  // The other exam is one choice away.
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^YAEL\b/ }).click();
  await expect(
    page.getByRole("button", { name: /^YAEL — Connecteurs \(מילות קישור\)/ })
  ).toBeVisible();
  // The retired starter list and the demo are gone: a curated install has no
  // local lists. « Listes personnalisées » holds only the bundled personal
  // lists.
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^Listes personnalisées\b/ }).click();
  await expect(
    page.getByRole("button", { name: /^Anglais › français/ })
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Listes personnalisées" })
  ).toBeVisible();
  // Grouped by course, like in the authoring build (French collation), and
  // with no « Autres listes »: every bundled personal list has a course.
  await expect(page.locator(".library-course-title")).toHaveText([
    "Comptabilité",
    "Excel",
    "Maths — mechina Bar-Ilan",
    "Micro-économie",
    "Oulpan",
    "Statistiques"
  ]);
  // Closed until opened: the subjects come first, not their lists.
  await expect(page.locator(".list-card")).toHaveCount(0);
  await openAllCourses(page);
  await expect(
    page.getByRole("button", { name: /^Mots ilan Berenstein/ })
  ).toBeVisible();
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^AMIRNET\b/ }).click();
  await expect(bundledCard(page)).toBeVisible();

  // Nothing in the top bar adds or moves content. "Exporter" and "Importer" are
  // gone together: an export nobody can import back is a dead end, and import
  // is the path this build exists to close. "Synchroniser" goes too — a cloud
  // pull adds lists, so it is an inbound content path like any other, and
  // lib/useCloudSync.ts gates it on the mode rather than trusting the
  // deployment's env vars. (With no Supabase vars set, as in CI, that button is
  // absent anyway; this assertion bites on a machine that has them.)
  //
  // "Créer une liste" is in this list because leaving it out is how the leak
  // happened: the welcome panel has its own creation button under a DIFFERENT
  // label from the topbar's "Nouvelle liste", it shipped live to production,
  // and asserting only on the topbar label never saw it. It is display:none
  // below 760px, so only the `curated` project's assertion bites — the
  // `curated-mobile` one passes on an element the a11y tree omits.
  for (const name of [
    "Nouvelle liste",
    "Créer une liste",
    "Importer",
    "Exporter",
    "Synchroniser"
  ]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  // And the copy beside it does not promise what the build cannot do.
  await expect(page.getByText(/Crée tes listes de vocabulaire/)).toHaveCount(0);
  // The file input is not merely hidden behind a button — it is not rendered.
  await expect(page.getByLabel("Importer un fichier JSON AJ Words")).toHaveCount(
    0
  );
  // Per-list edit and delete.
  await expect(
    page.getByRole("button", { name: `Modifier ${BUNDLED_TITLE}` })
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `Supprimer ${BUNDLED_TITLE}` })
  ).toHaveCount(0);

  await openBundledList(page);

  // Nothing on the list itself either. Sharing goes too: it is the outbound half
  // of the same import path.
  for (const name of [
    "Ajouter un mot",
    "Modifier la liste",
    "Supprimer la liste",
    "Partager la liste"
  ]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  // No per-word edit or delete on any card.
  await expect(page.getByRole("button", { name: /^Modifier / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Supprimer / })).toHaveCount(0);

  // Resetting progress stays: that is progress, not content, and starting a list
  // over is an ordinary study move.
  await expect(
    page.getByRole("button", { name: "Réinitialiser la progression" })
  ).toBeVisible();
});

test("a bundled list is studiable, and the progress survives a reload", async ({
  page
}) => {
  await gotoHome(page);
  await openBundledList(page);

  // A quiz actually runs on bundled content — the library is not a dead screen.
  await startMode(page, "Quiz écrit");
  await expect(quizPrompt(page)).not.toBeEmpty();
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();

  // Record progress the cheapest way: one flashcard swipe writes a real SRS box.
  await startMode(page, "Cartes mémo");
  await page.getByRole("button", { name: "Acquis" }).click();
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })
  ).toBeVisible();
  await expect(advancedBadge(page)).toBeVisible();
  expect(await bundledProgress(page)).toEqual({ stored: true, advanced: 1 });

  // THE regression test. A bundled list is persisted as a progress OVERLAY:
  // only the items whose progress changed, and only their id + progress — no
  // word, no translation. That is byte for byte the shape the orphaned-overlay
  // backstop in lib/retired-lists.ts hunts for, so before it learned to spare
  // live builtins it deleted this on every single load, silently.
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })
  ).toBeVisible();
  await expect(advancedBadge(page)).toBeVisible();
  expect(await bundledProgress(page)).toEqual({ stored: true, advanced: 1 });

  // And again, because the first reload is the one that writes the overlay back:
  // a filter that ate it would do so on the load after that.
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })
  ).toBeVisible();
  expect(await bundledProgress(page)).toEqual({ stored: true, advanced: 1 });
});

test("a share link imports nothing", async ({ page }) => {
  await gotoHome(page);
  const before = await page.evaluate(() => {
    const raw = window.localStorage.getItem("worddeck.v1.lists");
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.length : 0;
  });

  // `#share=` is the only inbound content path that is not a button, so hiding
  // buttons would have left it open. The token does not even need to be valid:
  // a build that honours the fragment shows a modal or an error notice, and a
  // build that ignores it shows neither.
  await page.goto("/#share=ZmFrZS10b2tlbg");
  await expect(
    page.getByRole("heading", { name: "Listes de mots" })
  ).toBeVisible();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".transfer-notice")).toHaveCount(0);

  const after = await page.evaluate(() => {
    const raw = window.localStorage.getItem("worddeck.v1.lists");
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.length : 0;
  });
  expect(after).toBe(before);
});

test("local lists left by an earlier build stay stored but out of sight", async ({
  page
}) => {
  // An earlier beta seeded a deletable demo list; a tester on a curated build
  // could neither edit nor delete it, so the library hides it. It is not deleted.
  await page.addInitScript(() => {
    if (window.localStorage.getItem("worddeck.v1.lists")) {
      return;
    }
    window.localStorage.setItem(
      "worddeck.v1.lists",
      JSON.stringify([
        {
          id: "leftover-local-list",
          title: "Liste restée d'un ancien essai",
          language: "Anglais / Français",
          items: [
            { id: "leftover-1", word: "dog", translation: "chien" },
            { id: "leftover-2", word: "cat", translation: "chat" }
          ],
          testHistory: []
        }
      ])
    );
  });

  await gotoHome(page);
  await expect(bundledCard(page)).toBeVisible();
  await expect(page.getByText("Liste restée d'un ancien essai")).toHaveCount(0);
  // « Listes personnalisées » shows the bundled personal list, never the
  // leftover local one.
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^Listes personnalisées\b/ }).click();
  await openAllCourses(page);
  await expect(
    page.getByRole("button", { name: /^Mots ilan Berenstein/ })
  ).toBeVisible();
  await expect(page.getByText("Liste restée d'un ancien essai")).toHaveCount(0);
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^AMIRNET\b/ }).click();

  // Opening it by URL shows nothing of it either.
  await page.goto("/?list=leftover-local-list");
  await expect(
    page.getByRole("heading", { level: 1, name: "Liste restée d'un ancien essai" })
  ).toHaveCount(0);
  // …and does not leave the panel stuck on its loading state: the library is back.
  await expect(page.getByText("Chargement de la liste")).toHaveCount(0);
  await expect(bundledCard(page)).toBeVisible();

  // Same for a remembered selection (ajwords.v1.ui) naming the hidden list.
  await page.evaluate(() =>
    window.localStorage.setItem(
      "ajwords.v1.ui",
      JSON.stringify({ selectedListId: "leftover-local-list" })
    )
  );
  await page.goto("/");
  await expect(page.getByText("Chargement de la liste")).toHaveCount(0);
  await expect(bundledCard(page)).toBeVisible();

  const stillStored = await page.evaluate(() =>
    (window.localStorage.getItem("worddeck.v1.lists") ?? "").includes(
      "leftover-local-list"
    )
  );
  expect(stillStored).toBe(true);
});

// The mock exams ship in this build too: they add no content (they only
// draw from the bundle). The full runs are covered by mock-exams.spec.ts in
// the authoring pass; this checks they are offered and start.
test("the mock exams are offered and start", async ({ page }) => {
  await gotoHome(page);
  await expect(page.locator(".mock-exams-title")).toContainText("Examens blancs");
  await page.locator(".mock-card").filter({ hasText: "Examen blanc 1" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /l’examen$/ }).click();
  await expect(page.locator(".study-count")).toHaveText("1 / 18");
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
});
