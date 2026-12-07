import { expect, test, type Page } from "@playwright/test";
import { feedback, gotoHome, startMode } from "./helpers";

// « Examen de test » (mode `mock-exam`, lib/mock-exam.ts): one per exam, drawn
// from every bundled list of that exam, timed, ending with an ESTIMATED score
// on the 50–150 scale — and nothing of it is ever saved: no SRS progress, no
// test history, no quiz session, not even the remembered list. The curated
// build gets the same entry; curated-library.spec.ts covers it there.

const BUNDLED_TITLE = "Amirnet — Mots 1";

const mockExamEntry = (page: Page, exam: "AMIRNET" | "YAEL") =>
  page.getByRole("button", { name: `Examen de test — ${exam}`, exact: true });

const libraryHeading = (page: Page) =>
  page.getByRole("heading", { name: "Listes de mots" });

const count = (page: Page) => page.locator(".study-count");

/** Every localStorage key and value: the « nothing saved » yardstick. */
const storageSnapshot = (page: Page) =>
  page.evaluate(() => {
    const entries: Record<string, string | null> = {};
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)!;
      entries[key] = window.localStorage.getItem(key);
    }
    return entries;
  });

/**
 * Some real state first, so the snapshot has something to lose: progress on a
 * bundled list (lists + flashcard position + remembered list), then back home.
 */
const withSomeProgress = async (page: Page) => {
  await gotoHome(page);
  await page.getByRole("button", { name: new RegExp(`^${BUNDLED_TITLE}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name: BUNDLED_TITLE })).toBeVisible();
  await startMode(page, "Cartes mémo");
  await page.getByRole("button", { name: "Acquis" }).click();
  await expect(count(page)).toHaveText(/^2 \//);
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  // The brand: « Accueil » loses its label below 520px.
  await page.locator(".brand-button").click();
  await expect(libraryHeading(page)).toBeVisible();
};

/** « Je ne sais pas » then « Suivant »/« Terminer », for the current question. */
const skipQuestion = async (page: Page, last: boolean) => {
  await page.getByRole("button", { name: "Je ne sais pas", exact: true }).click();
  await expect(feedback(page)).toContainText("Réponse :");
  await expect(feedback(page)).toContainText("Pas de souci — regarde bien la réponse.");
  await expect(page.getByRole("button", { name: "J'avais raison" })).toHaveCount(0);
  await page.getByRole("button", { name: last ? "Terminer" : "Suivant" }).click();
  if (!last) {
    await expect(feedback(page)).toBeHidden();
  }
};

test("the AMIRNET mock exam runs to an estimated score and saves nothing", async ({
  page
}) => {
  await withSomeProgress(page);
  const before = await storageSnapshot(page);
  expect(Object.keys(before)).toEqual(
    expect.arrayContaining(["worddeck.v1.lists", "ajwords.v1.exam"])
  );

  const entry = mockExamEntry(page, "AMIRNET");
  await expect(entry).toBeVisible();
  await expect(entry).toContainText("20 questions tirées de toutes les listes AMIRNET");
  await expect(entry).toContainText("note estimée sur 150");
  // Only the chosen exam's.
  await expect(mockExamEntry(page, "YAEL")).toHaveCount(0);

  await entry.click();
  await expect(count(page)).toHaveText("1 / 20");
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.locator(".app-topbar")).toHaveCount(0);

  for (let question = 1; question <= 20; question += 1) {
    await expect(count(page)).toHaveText(`${question} / 20`);
    // Graded like the real thing: no retry, no encouragement toast.
    await expect(page.locator(".quiz-retry-badge")).toHaveCount(0);
    await expect(page.locator(".motivation-toast")).toHaveCount(0);
    await skipQuestion(page, question === 20);
  }

  await expect(
    page.getByRole("heading", { name: "Score estimé : 50 / 150" })
  ).toBeVisible();
  await expect(page.getByText("0 bonne réponse sur 20")).toBeVisible();
  // 0 % is a low score: an encouragement, no confetti.
  await expect(page.locator(".score-encouragement")).toBeVisible();
  await expect(page.locator(".score-encouragement-nudge")).toContainText(
    "retente un examen avec « Recommencer »"
  );
  await expect(page.locator("canvas.confetti-canvas")).toHaveCount(0);
  await expect(page.getByText(/Estimation indicative/)).toBeVisible();
  await expect(page.getByText(/Cette note n’est pas enregistrée/)).toBeVisible();
  expect(await storageSnapshot(page)).toEqual(before);

  // Leaving drops the score for good, and still writes nothing.
  await page.getByRole("button", { name: "Retour aux listes" }).click();
  await expect(libraryHeading(page)).toBeVisible();
  await expect(page.getByText(/Score estimé/)).toHaveCount(0);
  expect(await storageSnapshot(page)).toEqual(before);

  await page.reload();
  await expect(libraryHeading(page)).toBeVisible();
  await expect(page.getByText(/Score estimé/)).toHaveCount(0);
  expect(await storageSnapshot(page)).toEqual(before);
});

test("a reload in the middle of a mock exam loses it, and saves nothing", async ({
  page
}) => {
  await withSomeProgress(page);
  const before = await storageSnapshot(page);

  await mockExamEntry(page, "AMIRNET").click();
  await skipQuestion(page, false);
  await skipQuestion(page, false);
  await expect(count(page)).toHaveText("3 / 20");
  expect(await storageSnapshot(page)).toEqual(before);

  await page.reload();
  await expect(libraryHeading(page)).toBeVisible();
  await expect(count(page)).toHaveCount(0);
  expect(await storageSnapshot(page)).toEqual(before);

  // Starting again is a fresh exam, and the ✕ (after confirming) leaves it just as cleanly.
  await mockExamEntry(page, "AMIRNET").click();
  await expect(count(page)).toHaveText("1 / 20");
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  // A mock exam is never saved, so even the ✕ asks first.
  await page
    .getByRole("dialog", { name: "Quitter l'examen ?" })
    .getByRole("button", { name: "Quitter", exact: true })
    .click();
  await expect(libraryHeading(page)).toBeVisible();
  expect(await storageSnapshot(page)).toEqual(before);
});

test("the YAEL mock exam has 22 questions", async ({ page }) => {
  await gotoHome(page);
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^YAEL\b/ }).click();
  await expect(libraryHeading(page)).toBeVisible();

  const entry = mockExamEntry(page, "YAEL");
  await expect(entry).toContainText("22 questions tirées de toutes les listes YAEL");
  await expect(mockExamEntry(page, "AMIRNET")).toHaveCount(0);

  await entry.click();
  await expect(count(page)).toHaveText("1 / 22");
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  // A mock exam is never saved, so even the ✕ asks first.
  await page
    .getByRole("dialog", { name: "Quitter l'examen ?" })
    .getByRole("button", { name: "Quitter", exact: true })
    .click();
  await expect(libraryHeading(page)).toBeVisible();
});
