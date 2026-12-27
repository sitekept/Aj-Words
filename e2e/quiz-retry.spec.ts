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

// In-session relearning (lib/quiz-retry.ts): a card missed in a practice quiz
// comes back later in the same session, as practice only.

const WORDS: WordPair[] = [
  { word: "pomme", translation: "apple" },
  { word: "poire", translation: "pear" },
  { word: "cerise", translation: "cherry" },
  { word: "raisin", translation: "grape" }
];

const retryBadge = (page: Page) => page.locator(".quiz-retry-badge");

/** The stored progress of one card of a local list. */
const storedItem = (page: Page, listTitle: string, word: string) =>
  page.evaluate(
    ({ listTitle, word }) => {
      const lists = JSON.parse(localStorage.getItem("worddeck.v1.lists") ?? "[]");
      const list = (Array.isArray(lists) ? lists : lists.lists ?? []).find(
        (entry: { title: string }) => entry.title === listTitle
      );
      const item = list?.items.find((entry: { word: string }) => entry.word === word);
      return item
        ? { attempts: item.attempts, wrongCount: item.wrongCount, correctCount: item.correctCount }
        : null;
    },
    { listTitle, word }
  );

test("a missed card comes back at the end of a written quiz, survives a reload, and is not scored", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Retry", WORDS);
  await startMode(page, "Quiz écrit");

  const answers = answerMapFor(WORDS);
  const count = page.locator(".study-count");
  await expect(count).toHaveText("1 / 4");

  // The first three questions: right, and never flagged as a retry.
  for (const expected of ["2 / 4", "3 / 4", "4 / 4"]) {
    const prompt = await readPrompt(page);
    await expect(retryBadge(page)).toHaveCount(0);
    await submitWrittenAnswer(page, answers.get(prompt) ?? "");
    await expect(feedback(page)).toContainText("Correct");
    await nextQuestion(page);
    await expect(count).toHaveText(expected);
  }

  // The last question: missed. The run does not end — the button says
  // "Suivant", not "Terminer", and the card joins the end of the queue.
  const missed = await readPrompt(page);
  await submitWrittenAnswer(page, "zzz");
  await expect(feedback(page)).toContainText(`Réponse : ${answers.get(missed)}`);
  await expect(page.getByRole("button", { name: "Terminer" })).toHaveCount(0);
  await nextQuestion(page);
  await expect(count).toHaveText("5 / 5");
  await expect(retryBadge(page)).toBeVisible();
  expect(await readPrompt(page)).toBe(missed);

  // The first answer was recorded once; the retry has not touched it.
  await expect.poll(() => storedItem(page, "E2E Retry", missed)).toMatchObject({
    attempts: 1,
    wrongCount: 1
  });

  // A reload resumes on the retry, still flagged.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Retry" })).toBeVisible();
  await startMode(page, "Quiz écrit");
  await expect(count).toHaveText("5 / 5");
  await expect(retryBadge(page)).toBeVisible();
  expect(await readPrompt(page)).toBe(missed);

  // Answered right this time: now it is the end.
  await submitWrittenAnswer(page, answers.get(missed) ?? "");
  await expect(feedback(page)).toContainText("Correct");
  await nextQuestion(page, true);

  // The score counts each card once, on its first answer: 3 of 4, not 4 of 5.
  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(page.getByText("3 bonnes réponses sur 4")).toBeVisible();
  // And the correct retry did not undo the miss in the SRS.
  await expect.poll(() => storedItem(page, "E2E Retry", missed)).toMatchObject({
    attempts: 1,
    wrongCount: 1,
    correctCount: 0
  });
});

test("« J'avais raison » clears a miss before it is queued", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Retry Override", WORDS);
  await startMode(page, "Quiz écrit");

  const answers = answerMapFor(WORDS);
  for (let index = 0; index < WORDS.length; index += 1) {
    const prompt = await readPrompt(page);
    if (index === 0) {
      await submitWrittenAnswer(page, "zzz");
      await page.getByRole("button", { name: "J'avais raison" }).click();
    } else {
      await submitWrittenAnswer(page, answers.get(prompt) ?? "");
    }
    await expect(feedback(page)).toContainText("Correct");
    await nextQuestion(page, index === WORDS.length - 1);
  }

  await expect(page.getByText("4 bonnes réponses sur 4")).toBeVisible();
});

test("« Me tester » is graded like the real thing: a miss does not come back", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Retry Test", WORDS);
  // A fresh list has nothing to review yet, so the button reads « Me tester ».
  await startMode(page, /^(Réviser|Me tester)/);

  const answers = answerMapFor(WORDS);
  const count = page.locator(".study-count");
  for (let index = 0; index < WORDS.length; index += 1) {
    const prompt = await readPrompt(page);
    const correct = answers.get(prompt) ?? "";
    const choices = page.locator(".choice-option");

    if (await choices.count()) {
      const texts = (await choices.allInnerTexts()).map((text) => text.trim());
      const pick = index === 0 ? texts.find((text) => text !== correct) ?? "" : correct;
      await choices.getByText(pick, { exact: true }).click();
      await page.getByRole("button", { name: "Valider" }).click();
    } else {
      await submitWrittenAnswer(page, index === 0 ? "zzz" : correct);
    }

    await expect(feedback(page)).toBeVisible();
    await expect(count).toHaveText(`${index + 1} / 4`);
    await nextQuestion(page, index === WORDS.length - 1);
  }

  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(page.getByText("3 bonnes réponses sur 4")).toBeVisible();
  await expect(retryBadge(page)).toHaveCount(0);
});

test("multiple choice retries a missed card as multiple choice", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Retry Choice", WORDS);
  await startMode(page, "Choix multiple");

  const answers = answerMapFor(WORDS);
  const count = page.locator(".study-count");
  const choices = page.locator(".choice-option");

  // Miss the first question.
  const missed = await readPrompt(page);
  const correct = answers.get(missed) ?? "";
  const texts = (await choices.allInnerTexts()).map((text) => text.trim());
  await choices.getByText(texts.find((text) => text !== correct) ?? "", { exact: true }).click();
  await page.getByRole("button", { name: "Valider" }).click();
  await nextQuestion(page);
  await expect(count).toHaveText("2 / 5");

  // Three questions in between, answered right; then the missed card is back.
  for (let index = 0; index < 3; index += 1) {
    await expect(retryBadge(page)).toHaveCount(0);
    const prompt = await readPrompt(page);
    await choices.getByText(answers.get(prompt) ?? "", { exact: true }).click();
    await page.getByRole("button", { name: "Valider" }).click();
    await nextQuestion(page);
  }

  await expect(count).toHaveText("5 / 5");
  await expect(retryBadge(page)).toBeVisible();
  expect(await readPrompt(page)).toBe(missed);
  await expect(choices).toHaveCount(4);
  await choices.getByText(correct, { exact: true }).click();
  await page.getByRole("button", { name: "Valider" }).click();
  await nextQuestion(page, true);
  await expect(page.getByText("3 bonnes réponses sur 4")).toBeVisible();
});
