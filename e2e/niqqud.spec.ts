import { expect, test, type Page } from "@playwright/test";
import {
  createListWithTerms,
  feedback,
  frenchCards,
  gotoHome,
  quizPrompt,
  readPrompt,
  startMode,
  submitWrittenAnswer
} from "./helpers";

// The Hebrew vowels (lib/niqqud.ts): shown on the French page by default,
// hidden by « Voyelles », never part of what is graded or stored.

const LIST = "perso-oulpan-petits-mots";
const CARDS = frenchCards(LIST);
const POINTS = /[֑-ֽֿׁׂ]/;
const strip = (text: string) => text.replace(/[֑-ֽֿׁׂ]/g, "");

const openList = async (page: Page, id = LIST) => {
  await page.goto(`/?list=${id}`);
  await expect(page.locator(".detail-header")).toBeVisible();
};
const toggle = (page: Page) => page.getByRole("button", { name: "Voyelles", exact: true });
const firstWord = (page: Page) => page.locator(".word-pair strong").first();

test("the list shows the vowels; the button hides them, and a reload remembers it", async ({ page }) => {
  await openList(page);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect(firstWord(page)).toHaveText(POINTS);
  expect(strip(await firstWord(page).innerText())).toBe(CARDS[0].word);

  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".word-list")).not.toContainText(POINTS);
  await expect(firstWord(page)).toHaveText(CARDS[0].word);

  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(firstWord(page)).toHaveText(CARDS[0].word);

  await toggle(page).click();
  await expect(firstWord(page)).toHaveText(POINTS);
});

test("in a quiz: switched without losing the question", async ({ page }) => {
  await openList(page);
  await startMode(page, "Quiz écrit");
  const shown = await readPrompt(page);
  expect(shown).toMatch(POINTS);

  await toggle(page).click();
  await expect(quizPrompt(page)).toHaveText(strip(shown));
  await toggle(page).click();
  await expect(quizPrompt(page)).toHaveText(shown);
});

test("an answer typed without vowels is right", async ({ page }) => {
  await openList(page);
  await page.getByRole("button", { name: "Traduction → Mot" }).click();
  await startMode(page, "Quiz écrit");
  const asked = strip(await readPrompt(page));
  const card = CARDS.find((item) => item.translation === asked)!;
  await submitWrittenAnswer(page, card.word);
  await expect(feedback(page)).toHaveClass(/correct/);
});

test("a choice answer picked with its vowels is graded and stored without them", async ({ page }) => {
  await openList(page, "perso-oulpan-present");
  await startMode(page, "Choix multiple");
  const sentence = strip(await readPrompt(page)).replace(/_+/g, "____");
  const card = frenchCards("perso-oulpan-present").find((item) => item.translation === sentence)!;
  const options = await page.locator(".choice-option").allInnerTexts();
  expect(options.every((option) => POINTS.test(option))).toBe(true);
  const index = options.findIndex((option) => strip(option).trim() === card.word);
  await page.locator(".choice-option").nth(index).click();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(feedback(page)).toHaveClass(/correct/);
  await page.getByRole("button", { name: "Suivant" }).click();
  const stored = await page.evaluate(() => JSON.stringify({ ...window.localStorage }));
  expect(stored).not.toMatch(POINTS);
});

test("flashcards have the switch too", async ({ page }) => {
  await openList(page);
  await startMode(page, "Cartes mémo");
  const front = page.locator(".flashcard-front strong");
  await expect(front).toHaveText(POINTS);
  await toggle(page).click();
  await expect(front).not.toHaveText(POINTS);
});

test("no button where there is nothing to point: a list made in the app stays as typed", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "Ma liste", [{ word: "שולחן", translation: "table" }]);
  await expect(firstWord(page)).toHaveText("שולחן");
  await expect(toggle(page)).toHaveCount(0);
});

test("the Hebrew version is unchanged: no vowels, no button", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("ajwords.v1.locale", "he"));
  await openList(page, "perso-compta-bases");
  await expect(page.locator(".word-list")).toBeVisible();
  await expect(page.locator(".word-list")).not.toContainText(POINTS);
  await expect(page.locator(".niqqud-toggle")).toHaveCount(0);
});
