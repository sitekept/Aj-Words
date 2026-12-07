import { expect, test } from "@playwright/test";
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

const WORDS: WordPair[] = [
  { word: "chien", translation: "dog" },
  { word: "bonjour", translation: "hello" },
  { word: "deja", translation: "déjà" },
  { word: "merci", translation: "thanks" }
];

test("written quiz: strict verdicts, word diff, manual override, and final score", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Written", WORDS);
  await startMode(page, "Quiz écrit");

  await expect(page.locator(".study-count")).toHaveText("1 / 4");
  const answers = answerMapFor(WORDS);

  // Question order is random; branch on the displayed prompt.
  for (let index = 0; index < WORDS.length; index += 1) {
    const prompt = await readPrompt(page);

    if (prompt === "deja") {
      // Accent-stripped answer for an accented translation is accepted.
      await submitWrittenAnswer(page, "deja");
      await expect(feedback(page)).toContainText("Correct");
    } else if (prompt === "bonjour") {
      // Spelling is strict: a one-letter typo is a miss, shown as a misspelled
      // word (typed letters, then the right spelling). « J'avais raison » is
      // the escape hatch.
      await submitWrittenAnswer(page, "helo");
      await expect(feedback(page)).toContainText("Réponse : hello");
      const misspelled = page.locator(".answer-diff .diff-word-misspelled");
      await expect(misspelled).toHaveCount(1);
      await expect(misspelled.locator(".diff-word-expected")).toHaveText("hello");

      await page.getByRole("button", { name: "J'avais raison" }).click();
      await expect(feedback(page)).toContainText("Correct");
      await expect(page.locator(".answer-diff")).toBeHidden();
    } else if (prompt === "chien") {
      // Wrong answer: correction line + word diff, then manual override.
      await submitWrittenAnswer(page, "completely wrong");
      await expect(feedback(page)).toContainText("Réponse : dog");
      await expect(page.locator(".answer-diff")).toBeVisible();

      await page.getByRole("button", { name: "J'avais raison" }).click();
      await expect(feedback(page)).toContainText("Correct");
      await expect(page.locator(".answer-diff")).toBeHidden();
      await expect(
        page.getByRole("button", { name: "J'avais raison" })
      ).toBeHidden();
    } else {
      // Exact answer.
      await submitWrittenAnswer(page, answers.get(prompt) ?? "");
      await expect(feedback(page)).toContainText("Correct");
    }

    await nextQuestion(page, index === WORDS.length - 1);
  }

  // Score screen totals: the overrides flipped both misses, so 4 of 4.
  await expect(page.getByRole("heading", { name: "Résultat" })).toBeAttached();
  await expect(page.getByText("4 bonnes réponses sur 4")).toBeVisible();
  await expect(page.locator(".score-ring")).toHaveAttribute(
    "aria-label",
    "100 pour cent de bonnes réponses"
  );
});
