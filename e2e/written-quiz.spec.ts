import { expect, test } from "@playwright/test";
import {
  answerMapFor,
  createListWithTerms,
  feedback,
  gotoHome,
  nextQuestion,
  readPrompt,
  seedExamChoice,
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

// « Me tester » / « Réviser » is what the list's big button starts, and a
// definition put in the learner's own words is refused by the strict checker:
// « J'avais raison » must be there too, and count exactly as a right answer.
test("« Réviser » / « Me tester »: « J'avais raison » counts the answer as typed right", async ({
  page
}) => {
  // Three cards: fewer than four distinct answers, so multiple choice is
  // unavailable (canUseChoice) and every question of the run is typed.
  const THREE: WordPair[] = WORDS.slice(0, 3);
  const TITLE = "E2E Self-correction Test";

  await gotoHome(page);
  await createListWithTerms(page, TITLE, THREE);
  // A fresh list has nothing to review yet, so the button reads « Me tester ».
  await startMode(page, /^(Réviser|Me tester)/);

  await expect(page.locator(".study-count")).toHaveText("1 / 3");
  const answers = answerMapFor(THREE);
  const markRight = page.getByRole("button", { name: "J'avais raison" });

  for (let index = 0; index < THREE.length; index += 1) {
    const prompt = await readPrompt(page);
    // No choice question: the typed field is always there.
    await expect(page.locator(".choice-option")).toHaveCount(0);

    if (index < 2) {
      // The first two cards are missed on purpose, the second one to prove
      // the override is not a one-off.
      await submitWrittenAnswer(page, "completely wrong");
      await expect(feedback(page)).toContainText(`Réponse : ${answers.get(prompt)}`);
      await expect(page.locator(".answer-diff")).toBeVisible();
      await expect(markRight).toBeVisible();

      await markRight.click();
      await expect(feedback(page)).toContainText("Correct");
      await expect(feedback(page)).not.toContainText("Réponse :");
      await expect(page.locator(".answer-diff")).toBeHidden();
      await expect(markRight).toBeHidden();
    } else {
      await submitWrittenAnswer(page, answers.get(prompt) ?? "");
      await expect(feedback(page)).toContainText("Correct");
      // Already right: nothing to correct.
      await expect(markRight).toBeHidden();
    }

    await nextQuestion(page, index === THREE.length - 1);
  }

  // « Me tester » never retries: three questions, three answers, all right.
  await expect(page.getByRole("heading", { name: "Résultat" })).toBeAttached();
  await expect(page.getByText("3 bonnes réponses sur 3")).toBeVisible();
  await expect(page.locator(".score-ring")).toHaveAttribute(
    "aria-label",
    "100 pour cent de bonnes réponses"
  );

  // Stored exactly as if typed right: each card has one correct attempt and
  // no miss, and the history entry holds three correct attempts.
  await expect
    .poll(() =>
      page.evaluate((title) => {
        const raw = window.localStorage.getItem("worddeck.v1.lists");
        const lists = (raw ? JSON.parse(raw) : []) as Array<{
          title: string;
          items: Array<{ attempts: number; correctCount: number; wrongCount: number }>;
          testHistory: Array<{
            mode: string;
            correctCount: number;
            total: number;
            attempts: Array<{ isCorrect: boolean; dontKnow?: boolean }>;
          }>;
        }>;
        const list = lists.find((entry) => entry.title === title);
        if (!list) {
          return null;
        }
        const [entry] = list.testHistory;
        return {
          cards: list.items.map(
            (item) => `${item.attempts}/${item.correctCount}/${item.wrongCount}`
          ),
          mode: entry?.mode,
          correct: entry?.correctCount,
          total: entry?.total,
          allAttemptsCorrect: entry?.attempts.every(
            (attempt) => attempt.isCorrect && !attempt.dontKnow
          )
        };
      }, TITLE)
    )
    .toEqual({
      cards: ["1/1/0", "1/1/0", "1/1/0"],
      mode: "test",
      correct: 3,
      total: 3,
      allAttemptsCorrect: true
    });
});

// The timed exam is the one mode without the override (allowsSelfCorrection):
// it simulates the real exam, where nobody corrects the paper for you.
test("Chrono examen: a typed miss gets no « J'avais raison »", async ({ page }) => {
  // An exam list of three cards: fewer than four distinct answers, so the
  // series cannot be multiple choice and its questions are typed.
  const LIST = { id: "e2e-exam-typed", title: "E2E Chrono typed" };
  await seedExamChoice(page);
  await page.addInitScript(
    (list) => {
      if (!window.localStorage.getItem("worddeck.v1.lists")) {
        window.localStorage.setItem("worddeck.v1.lists", JSON.stringify([list]));
      }
    },
    {
      ...LIST,
      language: "Français / Anglais",
      exam: "amirnet",
      items: WORDS.slice(0, 3).map((pair, index) => ({ id: `exam-typed-${index}`, ...pair })),
      testHistory: []
    }
  );

  await page.goto(`/?list=${LIST.id}`);
  await expect(page.getByRole("heading", { level: 1, name: LIST.title })).toBeVisible();
  await startMode(page, "Chrono examen");

  await expect(page.locator(".study-count")).toHaveText("1 / 3");
  await readPrompt(page);
  await expect(page.locator(".choice-option")).toHaveCount(0);

  await submitWrittenAnswer(page, "completely wrong");
  await expect(feedback(page)).toContainText("Réponse :");
  await expect(page.locator(".answer-diff")).toBeVisible();
  // The miss is shown and corrected word by word, but it stays a miss.
  await expect(page.getByRole("button", { name: "Suivant" })).toBeVisible();
  await expect(page.getByRole("button", { name: "J'avais raison" })).toHaveCount(0);
});
