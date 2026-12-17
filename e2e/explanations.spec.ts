import { expect, test, type Page } from "@playwright/test";
import { feedback, readPrompt, startMode, submitWrittenAnswer } from "./helpers";

// A card's note and example are shown once the question is answered, and on
// the back of every flashcard — never before, and never while a clock runs.

const LONG_NOTE =
  "shoulhan · masculin, malgré un pluriel en -ot : שולחנות. L'adjectif reste donc au masculin pluriel : שולחנות גדולים, et jamais au féminin. La même chose vaut pour חלון et pour כיסא, dont le pluriel finit aussi en -ot alors que le mot est masculin.";

const WORDS = [
  { word: "שולחן", translation: "table", note: LONG_NOTE, example: "השולחן ליד החלון." },
  { word: "דלת", translation: "porte", note: "delet", example: "הדלת פתוחה." },
  { word: "ספר", translation: "livre", note: "sefer", example: "הספר על השולחן." },
  { word: "עט", translation: "stylo", note: "et", example: "העט שלי כחול." }
];

const list = (id: string, cards: object[], extra: object = {}) => ({
  id,
  title: id,
  language: "Hébreu / Français",
  items: cards.map((card, index) => ({ id: `${id}-${index}`, ...card })),
  testHistory: [],
  ...extra
});

const LISTS = [
  list("e2e-notes", WORDS),
  list("e2e-bare", WORDS.map(({ word, translation }) => ({ word, translation }))),
  list("e2e-chrono", WORDS, { exam: "yael" })
];

const open = async (page: Page, id: string) => {
  await page.addInitScript((lists) => {
    if (!window.localStorage.getItem("worddeck.v1.lists")) {
      window.localStorage.setItem("worddeck.v1.lists", lists);
    }
  }, JSON.stringify(LISTS));
  await page.goto(`/?list=${id}`);
  await expect(page.locator(".detail-header")).toBeVisible();
};

const explanation = (page: Page) => page.locator(".answer-explanation");
// These words are also in the bundle, so the French page shows them with vowels.
const strip = (text: string) => text.replace(/[\u0591-\u05BD\u05BF\u05C1\u05C2]/g, "");
const cardFor = (prompt: string) => WORDS.find((card) => card.word === strip(prompt))!;

test("the note and the example appear after a right answer, not before", async ({ page }) => {
  await open(page, "e2e-notes");
  await startMode(page, "Quiz écrit");
  const card = cardFor(await readPrompt(page));
  await expect(explanation(page)).toHaveCount(0);
  await submitWrittenAnswer(page, card.translation);
  await expect(feedback(page)).toHaveClass(/correct/);
  await expect(explanation(page)).toContainText(card.note);
  await expect(explanation(page)).toContainText(card.example);
});

test("they appear after a miss and after « Je ne sais pas »", async ({ page }) => {
  await open(page, "e2e-notes");
  await startMode(page, "Quiz écrit");
  const missed = cardFor(await readPrompt(page));
  await submitWrittenAnswer(page, "zzz");
  await expect(explanation(page)).toContainText(missed.note);
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(explanation(page)).toHaveCount(0);
  const unknown = cardFor(await readPrompt(page));
  await page.getByRole("button", { name: "Je ne sais pas" }).click();
  await expect(explanation(page)).toContainText(unknown.note);
});

test("a card with neither shows no empty block", async ({ page }) => {
  await open(page, "e2e-bare");
  await startMode(page, "Quiz écrit");
  await readPrompt(page);
  await submitWrittenAnswer(page, "zzz");
  await expect(feedback(page)).toBeVisible();
  await expect(explanation(page)).toHaveCount(0);
});

test("the Chrono examen shows none: its clock is running", async ({ page }) => {
  await open(page, "e2e-chrono");
  await startMode(page, "Chrono examen");
  await readPrompt(page);
  await page.locator(".choice-option").first().click();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(feedback(page)).toBeVisible();
  await expect(explanation(page)).toHaveCount(0);
});

test("a flashcard's back holds the note and the example, inside the card", async ({ page }) => {
  await open(page, "e2e-notes");
  await startMode(page, "Cartes mémo");
  await page.getByRole("button", { name: "Retourner", exact: true }).click();
  const back = page.locator(".flashcard-back");
  await expect(back.locator(".flashcard-note")).toHaveText([LONG_NOTE, "השולחן ליד החלון."]);
  await page.waitForTimeout(400);
  const card = (await back.boundingBox())!;
  for (const note of await back.locator(".flashcard-note").all()) {
    const box = (await note.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(card.y);
    expect(box.y + box.height).toBeLessThanOrEqual(card.y + card.height);
  }
});
