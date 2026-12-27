import { expect, test, type Page } from "@playwright/test";
import {
  answerMapFor,
  createListWithTerms,
  feedback,
  gotoHome,
  nextQuestion,
  readPrompt,
  startMode,
  submitWrittenAnswer,
  type WordPair
} from "./helpers";

// Rewards: a passing word of encouragement every ten words in the practice
// modes (MotivationToast, lib/motivation.ts) — never in the assessments — and
// a confetti burst (Confetti, a canvas portalled to <body>) when a run ends,
// except under prefers-reduced-motion. Below LOW_SCORE_THRESHOLD (50 %), no
// confetti: an encouragement and a next step instead.

const TWELVE: WordPair[] = [
  { word: "un", translation: "one" },
  { word: "deux", translation: "two" },
  { word: "trois", translation: "three" },
  { word: "quatre", translation: "four" },
  { word: "cinq", translation: "five" },
  { word: "six", translation: "six" },
  { word: "sept", translation: "seven" },
  { word: "huit", translation: "eight" },
  { word: "neuf", translation: "nine" },
  { word: "dix", translation: "ten" },
  { word: "onze", translation: "eleven" },
  { word: "douze", translation: "twelve" }
];
const FOUR = TWELVE.slice(0, 4);

const toast = (page: Page) => page.locator(".motivation-toast");
const confetti = (page: Page) => page.locator("canvas.confetti-canvas");

/** Answers a whole written quiz right, landing on the score screen. */
const answerAllRight = async (page: Page, pairs: WordPair[]) => {
  const answers = answerMapFor(pairs);
  for (let index = 0; index < pairs.length; index += 1) {
    const prompt = await readPrompt(page);
    await submitWrittenAnswer(page, answers.get(prompt) ?? "");
    await expect(feedback(page)).toContainText("Correct");
    await nextQuestion(page, index === pairs.length - 1);
  }
};

test("a practice quiz cheers after the tenth word, not before", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Dix mots", TWELVE);
  await startMode(page, "Quiz écrit");
  await expect(page.locator(".study-count")).toHaveText("1 / 12");

  // All right, so no retry is queued: question n is the n-th recorded word.
  const answers = answerMapFor(TWELVE);
  for (let index = 0; index < 10; index += 1) {
    await expect(toast(page)).toHaveCount(0);
    const prompt = await readPrompt(page);
    await submitWrittenAnswer(page, answers.get(prompt) ?? "");
    await expect(feedback(page)).toContainText("Correct");
    await nextQuestion(page);
  }

  await expect(toast(page)).toBeVisible();
  await expect(page.locator(".motivation-toast-region")).toHaveAttribute("role", "status");
  await expect(toast(page)).not.toBeEmpty();
  // It does not block the exercise: the next answer goes straight in.
  await expect(page.getByLabel("Réponse", { exact: true })).toBeEditable();
});

test("« Me tester » never interrupts with a toast", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Dix mots test", TWELVE);
  // A fresh list has nothing to review yet, so the button reads « Me tester ».
  await startMode(page, /^(Réviser|Me tester)/);
  await expect(page.locator(".study-count")).toHaveText("1 / 12");

  for (let index = 0; index < 11; index += 1) {
    await readPrompt(page);
    await page.getByRole("button", { name: "Je ne sais pas", exact: true }).click();
    await nextQuestion(page);
    await expect(toast(page)).toHaveCount(0);
  }
  await expect(page.locator(".study-count")).toHaveText("12 / 12");
});

test("confetti on the score screen and on the flashcards summary", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Confettis", FOUR);

  await startMode(page, "Quiz écrit");
  await answerAllRight(page, FOUR);
  await expect(page.getByText("4 bonnes réponses sur 4")).toBeVisible();
  await expect(confetti(page)).toHaveCount(1);
  await expect(page.locator(".score-reward")).toHaveText("Impressionnant !");
  // The burst is short-lived and gets out of the way.
  await expect(confetti(page)).toHaveCount(0, { timeout: 6_000 });

  await page.getByRole("button", { name: "Retour à la liste" }).click();
  await startMode(page, "Cartes mémo");
  for (let card = 1; card <= FOUR.length; card += 1) {
    await expect(page.locator(".study-count")).toHaveText(`${card} / ${FOUR.length}`);
    await page.getByRole("button", { name: "Acquis" }).click();
  }
  await expect(page.locator(".flashcard-summary")).toBeVisible();
  await expect(page.locator(".flashcard-summary-reward")).not.toBeEmpty();
  await expect(confetti(page)).toHaveCount(1);
});

test("a low score gets an encouragement, not confetti", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Score bas", FOUR);

  // « Me tester » never retries, so four « Je ne sais pas » end the run at 0 %.
  await startMode(page, /^(Réviser|Me tester)/);
  for (let index = 0; index < FOUR.length; index += 1) {
    await readPrompt(page);
    await page.getByRole("button", { name: "Je ne sais pas", exact: true }).click();
    await nextQuestion(page, index === FOUR.length - 1);
  }

  await expect(page.getByText("0 bonne réponse sur 4")).toBeVisible();
  const encouragement = page.locator(".score-encouragement");
  await expect(encouragement).toBeVisible();
  await expect(page.locator(".score-encouragement-phrase")).not.toBeEmpty();
  // A concrete next step: the words to review, then « Recommencer ».
  await expect(page.locator(".score-encouragement-nudge")).toContainText("mots à revoir");
  await expect(page.locator(".score-encouragement-nudge")).toContainText("Recommencer");
  await expect(page.locator(".score-reward")).toHaveCount(0);
  // Drawn once: a re-render does not swap the phrase.
  const phrase = await page.locator(".score-encouragement-phrase").innerText();
  await page.waitForTimeout(500);
  await expect(page.locator(".score-encouragement-phrase")).toHaveText(phrase);
  await expect(confetti(page)).toHaveCount(0);

  // Flashcards: one « Acquis » out of four is under half.
  await page.getByRole("button", { name: "Retour à la liste", exact: true }).click();
  await startMode(page, "Cartes mémo");
  for (let card = 1; card <= FOUR.length; card += 1) {
    await expect(page.locator(".study-count")).toHaveText(`${card} / ${FOUR.length}`);
    await page
      .getByRole("button", { name: card === 1 ? "Acquis" : "À revoir", exact: true })
      .click();
  }
  await expect(page.locator(".flashcard-summary")).toBeVisible();
  await expect(page.locator(".flashcard-summary-encouragement")).toBeVisible();
  await expect(page.locator(".flashcard-summary-encouragement-phrase")).not.toBeEmpty();
  await expect(page.locator(".flashcard-summary-reward")).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(confetti(page)).toHaveCount(0);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("no confetti at all", async ({ page }) => {
    await gotoHome(page);
    await createListWithTerms(page, "E2E Sans confettis", FOUR);
    await startMode(page, "Quiz écrit");
    await answerAllRight(page, FOUR);
    await expect(page.getByText("4 bonnes réponses sur 4")).toBeVisible();
    // The reward words stay; only the animation goes.
    await expect(page.locator(".score-reward")).toBeVisible();
    // Give a burst every chance to appear before asserting it never does.
    await page.waitForTimeout(500);
    await expect(confetti(page)).toHaveCount(0);
  });
});
