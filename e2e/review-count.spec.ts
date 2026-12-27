import { expect, test, type Page } from "@playwright/test";
import { nextQuestion, readPrompt, startMode, submitWrittenAnswer } from "./helpers";

// « À revoir » counts the cards already studied whose date has come — never a
// card nobody has seen. A list not started has no badge, whatever its size,
// and « Réviser (n) » asks exactly the n cards it announces.

const WORDS = [
  ["house", "maison"],
  ["bread", "pain"],
  ["water", "eau"],
  ["chair", "chaise"],
  ["window", "fenêtre"],
  ["flower", "fleur"]
] as const;

const PAST = "2026-01-05T08:00:00.000Z";
const FUTURE = "2099-01-05T08:00:00.000Z";
const studied = (dueAt: string) => ({
  attempts: 2,
  correctCount: 1,
  wrongCount: 1,
  box: 1,
  status: "learning",
  lastTestedAt: PAST,
  dueAt
});

const list = (id: string, progress: Record<number, object> = {}) => ({
  id,
  title: id,
  language: "Anglais / Français",
  items: WORDS.map(([word, translation], index) => ({
    id: `${id}-${index}`,
    word,
    translation,
    ...progress[index]
  })),
  testHistory: []
});

const open = async (page: Page, lists: object[], path: string) => {
  await page.addInitScript((stored) => {
    if (!window.localStorage.getItem("worddeck.v1.lists")) {
      window.localStorage.setItem("worddeck.v1.lists", stored);
      window.localStorage.setItem("ajwords.v1.exam", "perso");
    }
  }, JSON.stringify(lists));
  await page.goto(path);
};

const card = (page: Page, title: string) =>
  page.locator(".list-card").filter({ has: page.getByText(title, { exact: true }) });

test("a list nobody started has nothing to review, a started one only its due cards", async ({
  page
}) => {
  await open(
    page,
    [
      list("jamais-ouverte"),
      list("commencee", { 0: studied(PAST), 3: studied(PAST), 4: studied(FUTURE) })
    ],
    "/"
  );
  await expect(page.locator(".library-greeting")).toContainText("2 mots t’attendent aujourd’hui.");
  await page
    .getByRole("region", { name: "Autres listes", exact: true })
    .locator(".library-course-toggle")
    .click();
  await expect(card(page, "jamais-ouverte").locator(".due-badge")).toHaveCount(0);
  await expect(card(page, "commencee").locator(".due-badge")).toHaveText("2 à revoir");
  // No other subject has a badge: nothing in them was ever studied.
  await expect(page.locator(".library-course-heading .due-badge")).toHaveCount(1);

  await card(page, "commencee").locator(".list-card-main").click();
  await startMode(page, "Réviser (2)");
  const asked = new Set<string>();
  for (const last of [false, true]) {
    const prompt = await readPrompt(page);
    asked.add(prompt);
    const answer = WORDS.find(([word]) => word === prompt)![1];
    if (await page.locator(".choice-grid").count()) {
      await page.getByRole("radio", { name: answer, exact: true }).click();
      await page.getByRole("button", { name: "Valider", exact: true }).click();
    } else {
      await submitWrittenAnswer(page, answer);
    }
    await nextQuestion(page, last);
  }
  expect([...asked].sort()).toEqual(["chair", "house"]);
  await expect(page.locator(".score-ring")).toBeVisible();
});

test("a new list says « Me tester », is not called up to date, and has no forecast", async ({
  page
}) => {
  await open(page, [list("jamais-ouverte")], "/?list=jamais-ouverte");
  await expect(page.getByRole("button", { name: "Me tester", exact: true })).toBeVisible();
  await expect(page.getByText("Rien à revoir pour le moment")).toHaveCount(0);
  await expect(page.locator(".stats-due")).toHaveCount(0);
});

test("with nothing to review, the library greeting invites, without a number", async ({ page }) => {
  await open(page, [list("jamais-ouverte")], "/");
  const greeting = page.locator(".library-greeting");
  await expect(greeting).toContainText("Rien à revoir pour l’instant.");
  await expect(greeting).not.toContainText(/\d/);
  await expect(page.locator(".due-badge")).toHaveCount(0);
  await greeting.getByRole("button", { name: "Commencer", exact: true }).click();
  await expect(page.locator(".detail-header")).toBeVisible();
});
