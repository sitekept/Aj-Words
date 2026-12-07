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

// « Logo only »: an exercise (quiz, flashcards, the score that ends a quiz)
// gets the screen to itself — no top bar, no library panel, only a logo that
// is not a link, and a ✕ « Quitter l'exercice » to leave. Runs in both the
// desktop and the mobile project.

const WORDS: WordPair[] = [
  { word: "lune", translation: "moon" },
  { word: "soleil", translation: "sun" },
  { word: "etoile", translation: "star" },
  { word: "ciel", translation: "sky" }
];
const TITLE = "E2E Vue exercice";

const quitButton = (page: Page) =>
  page.getByRole("button", { name: "Quitter l'exercice", exact: true });

const expectExerciseView = async (page: Page) => {
  await expect(page.locator(".app-topbar")).toHaveCount(0);
  await expect(page.locator(".library-panel")).toBeHidden();
  const header = page.locator("header.exercise-topbar");
  await expect(header).toBeVisible();
  // The logo is there, and it is not a way out: nothing in it is clickable.
  await expect(header.locator("svg, img").first()).toBeVisible();
  await expect(header.locator("a, button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Accueil" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nouvelle liste" })).toHaveCount(0);
  await expect(quitButton(page)).toBeVisible();
};

const expectListDetail = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(page.locator(".app-topbar")).toBeVisible();
  await expect(page.locator("header.exercise-topbar")).toHaveCount(0);
};

test("quiz, flashcards and score show only the logo and the exercise", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, TITLE, WORDS);

  // Quiz.
  await startMode(page, "Quiz écrit");
  await expect(page.locator(".study-count")).toHaveText("1 / 4");
  await expectExerciseView(page);
  await quitButton(page).click();
  await expectListDetail(page);

  // Flashcards.
  await startMode(page, "Cartes mémo");
  await expect(page.getByRole("button", { name: "Acquis" })).toBeVisible();
  await expectExerciseView(page);
  await quitButton(page).click();
  await expectListDetail(page);

  // Score (the quiz resumes where it was left, at question 1).
  await startMode(page, "Quiz écrit");
  const answers = answerMapFor(WORDS);
  for (let index = 0; index < WORDS.length; index += 1) {
    const prompt = await readPrompt(page);
    await submitWrittenAnswer(page, answers.get(prompt) ?? "");
    await expect(feedback(page)).toContainText("Correct");
    await nextQuestion(page, index === WORDS.length - 1);
  }
  await expect(page.getByText("4 bonnes réponses sur 4")).toBeVisible();
  await expectExerciseView(page);
  // The labelled way back does the same as the ✕.
  await expect(page.getByRole("button", { name: "Recommencer" })).toBeVisible();
  await page.getByRole("button", { name: "Retour à la liste" }).click();
  await expectListDetail(page);
});

test("the ✕ on the score screen returns to the list", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, TITLE, WORDS);
  await startMode(page, "Quiz écrit");

  const answers = answerMapFor(WORDS);
  for (let index = 0; index < WORDS.length; index += 1) {
    const prompt = await readPrompt(page);
    await submitWrittenAnswer(page, answers.get(prompt) ?? "");
    await nextQuestion(page, index === WORDS.length - 1);
  }
  await expect(page.getByText("4 bonnes réponses sur 4")).toBeVisible();
  await expectExerciseView(page);

  await quitButton(page).click();
  await expectListDetail(page);
});
