import { expect, test } from "@playwright/test";
import {
  answerMapFor,
  createListWithTerms,
  feedback,
  gotoHome,
  quizPrompt,
  readPrompt,
  startMode,
  submitWrittenAnswer,
  type WordPair
} from "./helpers";

const WORDS: WordPair[] = [
  { word: "livre", translation: "book" },
  { word: "stylo", translation: "pen" },
  { word: "table", translation: "desk" },
  { word: "porte", translation: "door" }
];

// Cloze is triggered purely by the content: a run of two or more underscores
// in the translation (lib/cloze.ts). It used to be exercised through a bundled
// Hebrew sentence-completion list; those ship no more, so the fixture is built
// here. Four distinct missing words are exactly what a cloze card needs to be
// asked as multiple choice (lib/quiz-options.ts, canUseClozeChoice).
const CLOZE_WORDS: WordPair[] = [
  { word: "livre", translation: "Je lis un ______ tous les soirs." },
  { word: "stylo", translation: "Il écrit avec un ______ bleu." },
  { word: "table", translation: "Les assiettes sont sur la ______." },
  { word: "porte", translation: "Ferme la ______ en sortant." }
];

test("reverse direction prompts with the translation and grades the word", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Reverse", WORDS);

  const reverseToggle = page.getByRole("button", {
    name: "Traduction → Mot"
  });
  await reverseToggle.click();
  await expect(reverseToggle).toHaveAttribute("aria-pressed", "true");

  await startMode(page, "Quiz écrit");
  await expect(page.getByText("Tapez le mot")).toBeVisible();

  // The prompt is a translation; grading expects the word side.
  const reverseAnswers = answerMapFor(WORDS, "reverse");
  const prompt = await readPrompt(page);
  expect(Array.from(reverseAnswers.keys())).toContain(prompt);

  await submitWrittenAnswer(page, reverseAnswers.get(prompt) ?? "");
  await expect(feedback(page)).toContainText("Correct");
});

// Like the exams it prepares for, a gap-fill sentence is asked as multiple
// choice in the choice modes, picking among the list's other words.
test("cloze sentences are multiple choice in multiple-choice mode", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Cloze", CLOZE_WORDS);

  await startMode(page, "Choix multiple");

  await expect(page.getByText("Complétez la phrase")).toBeVisible();
  // Blank runs are normalized to a six-underscore blank in the prompt.
  await expect(quizPrompt(page)).toContainText("______");

  const prompt = await readPrompt(page);
  const expected = CLOZE_WORDS.find(
    (pair) => pair.translation.replace(/_{2,}/g, "______") === prompt
  )?.word;
  expect(expected).toBeDefined();

  const options = page.locator(".choice-grid").getByRole("radio");
  await expect(options).toHaveCount(4);
  // The options are the missing words, never the sentences.
  expect((await options.allInnerTexts()).map((text) => text.trim()).sort()).toEqual(
    CLOZE_WORDS.map((pair) => pair.word).sort()
  );
  await expect(page.getByLabel("Réponse", { exact: true })).toHaveCount(0);

  await page.getByRole("radio", { name: expected, exact: true }).click();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(feedback(page)).toContainText("Correct");
});

test("cloze sentences stay typed in the written quiz", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Cloze écrit", CLOZE_WORDS);

  await startMode(page, "Quiz écrit");

  await expect(page.getByText("Complétez la phrase")).toBeVisible();
  await expect(page.getByLabel("Réponse", { exact: true })).toBeVisible();
  await expect(page.locator(".choice-grid")).toHaveCount(0);
  await expect(quizPrompt(page)).toContainText("______");
});
