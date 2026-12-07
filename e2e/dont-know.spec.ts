import { expect, test, type Page } from "@playwright/test";
import {
  answerMapFor,
  createListWithTerms,
  feedback,
  gotoHome,
  readPrompt,
  seedExamChoice,
  startMode,
  submitWrittenAnswer,
  type WordPair
} from "./helpers";

// « Je ne sais pas »: in every quiz mode, written and choice alike, an honest
// miss. It shows the answer (no diff, no « J'avais raison »), counts as wrong,
// comes back as a retry in the practice modes, and sends the card back to the
// start of its schedule: Leitner box 0 and a fresh FSRS state.

const WORDS: WordPair[] = [
  { word: "pomme", translation: "apple" },
  { word: "poire", translation: "pear" },
  { word: "cerise", translation: "cherry" },
  { word: "raisin", translation: "grape" }
];

const KNOWN_LIST = { id: "e2e-dont-know-known", title: "E2E Je ne sais pas" };
const EXAM_LIST = { id: "e2e-dont-know-exam", title: "E2E Je ne sais pas chrono" };

// Cards well along their schedule (box 3, a long FSRS stability, due now), so
// that a reset to box 0 is visible — a fresh card is at box 0 already.
const advanced = (pair: WordPair, index: number, prefix: string) => ({
  id: `${prefix}-${index}`,
  ...pair,
  box: 3,
  dueAt: "2020-01-10T00:00:00.000Z",
  stability: 30,
  difficulty: 5,
  attempts: 3,
  correctCount: 3,
  wrongCount: 0,
  correctStreak: 3,
  wrongStreak: 0,
  lastTestedAt: "2020-01-01T00:00:00.000Z"
});

const SEEDED_LISTS = [
  {
    ...KNOWN_LIST,
    language: "Anglais / Français",
    items: WORDS.map((pair, index) => advanced(pair, index, "known")),
    testHistory: []
  },
  {
    ...EXAM_LIST,
    language: "Anglais / Français",
    exam: "amirnet",
    items: WORDS.map((pair, index) => advanced(pair, index, "exam")),
    testHistory: []
  }
];

const seedLists = async (page: Page) => {
  await seedExamChoice(page);
  // Seeded once: a reload must see what the app saved since.
  await page.addInitScript((lists) => {
    if (!window.localStorage.getItem("worddeck.v1.lists")) {
      window.localStorage.setItem("worddeck.v1.lists", JSON.stringify(lists));
    }
  }, SEEDED_LISTS);
};

const openList = async (page: Page, list: { id: string; title: string }) => {
  await page.goto(`/?list=${list.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: list.title })
  ).toBeVisible();
};

const dontKnowButton = (page: Page) =>
  page.getByRole("button", { name: "Je ne sais pas", exact: true });
const markRightButton = (page: Page) =>
  page.getByRole("button", { name: "J'avais raison" });
const retryBadge = (page: Page) => page.locator(".quiz-retry-badge");
const count = (page: Page) => page.locator(".study-count");

/** The stored schedule of one card, by word. */
const storedCard = (page: Page, listId: string, word: string) =>
  page.evaluate(
    ({ listId, word }) => {
      const raw = window.localStorage.getItem("worddeck.v1.lists");
      const lists = (raw ? JSON.parse(raw) : []) as Array<{
        id: string;
        items: Array<{
          word: string;
          box: number;
          status: string;
          stability?: number;
          wrongCount: number;
        }>;
      }>;
      const card = lists
        .find((list) => list.id === listId)
        ?.items.find((item) => item.word === word);
      return card
        ? {
            box: card.box,
            status: card.status,
            stability: card.stability,
            wrongCount: card.wrongCount
          }
        : null;
    },
    { listId, word }
  );

/** « Suivant », or « Terminer » when that is the button on offer. */
const advance = async (page: Page) => {
  const finish = page.getByRole("button", { name: "Terminer" });
  if (await finish.count()) {
    await finish.click();
    return true;
  }
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(feedback(page)).toBeHidden();
  return false;
};

test.beforeEach(async ({ page }) => {
  await seedLists(page);
});

test("written: « Je ne sais pas » shows the answer, survives a reload, resets the card and comes back", async ({
  page
}) => {
  const answers = answerMapFor(WORDS);
  await openList(page, KNOWN_LIST);
  await startMode(page, "Quiz écrit");
  await expect(count(page)).toHaveText("1 / 4");

  // Whatever was typed is dropped: « Je ne sais pas » is not a submission.
  const missed = await readPrompt(page);
  const missedAnswer = answers.get(missed) ?? "";
  await page.getByLabel("Réponse", { exact: true }).fill("zzz");
  await dontKnowButton(page).click();

  await expect(feedback(page)).toHaveClass(/dont-know/);
  await expect(feedback(page)).toContainText(`Réponse : ${missedAnswer}`);
  await expect(feedback(page)).toContainText("Pas de souci — ce mot repart de zéro.");
  await expect(page.locator(".answer-diff")).toHaveCount(0);
  await expect(markRightButton(page)).toHaveCount(0);
  await expect(dontKnowButton(page)).toHaveCount(0);

  // A reload between « Je ne sais pas » and « Suivant » keeps the flag: same
  // question, same feedback, still no « J'avais raison ».
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: KNOWN_LIST.title })
  ).toBeVisible();
  await startMode(page, "Quiz écrit");
  await expect(count(page)).toHaveText("1 / 4");
  await expect(feedback(page)).toContainText(`Réponse : ${missedAnswer}`);
  await expect(feedback(page)).toContainText("Pas de souci — ce mot repart de zéro.");
  await expect(markRightButton(page)).toHaveCount(0);

  // « Suivant » records it: box 0, a fresh FSRS state, one more miss.
  await advance(page);
  await expect
    .poll(() => storedCard(page, KNOWN_LIST.id, missed))
    .toMatchObject({ box: 0, status: "learning", wrongCount: 1 });
  const reset = await storedCard(page, KNOWN_LIST.id, missed);
  expect(reset?.stability).toBeLessThan(1);
  // The other cards were not touched yet.
  const other = WORDS.find((pair) => pair.word !== missed)!.word;
  expect((await storedCard(page, KNOWN_LIST.id, other))?.box).toBe(3);

  // The rest, answered right; the missed card comes back as a retry, where
  // « Je ne sais pas » resets nothing (a retry is never recorded).
  let sawRetry = false;
  for (let step = 0; step < 10; step += 1) {
    const prompt = await readPrompt(page);
    if ((await retryBadge(page).count()) && !sawRetry) {
      expect(prompt).toBe(missed);
      sawRetry = true;
      await dontKnowButton(page).click();
      await expect(feedback(page)).toContainText(
        "Pas de souci — regarde bien la réponse."
      );
    } else {
      await submitWrittenAnswer(page, answers.get(prompt) ?? "");
      await expect(feedback(page)).toContainText("Correct");
    }
    if (await advance(page)) {
      break;
    }
  }
  expect(sawRetry).toBe(true);

  // Counted wrong, once, and labelled as such on the score.
  await expect(page.getByText("3 bonnes réponses sur 4")).toBeVisible();
  await expect(
    page.locator(".result-list").getByText(`Je ne sais pas / ${missedAnswer}`)
  ).toBeVisible();
  await expect(
    page.locator(".attempt-answers dd").filter({ hasText: /^Je ne sais pas$/ })
  ).toHaveCount(1);
  await expect(page.getByText("Pas de réponse")).toHaveCount(0);
});

test("choice: « Je ne sais pas » needs no selection and shows the answer", async ({
  page
}) => {
  const answers = answerMapFor(WORDS);
  await gotoHome(page);
  await createListWithTerms(page, "E2E Je ne sais pas choix", WORDS);
  await startMode(page, "Choix multiple");
  await expect(page.locator(".choice-option")).toHaveCount(4);

  const prompt = await readPrompt(page);
  await expect(page.getByRole("button", { name: "Valider" })).toBeDisabled();
  await dontKnowButton(page).click();

  await expect(feedback(page)).toContainText(`Réponse : ${answers.get(prompt)}`);
  await expect(feedback(page)).toContainText("Pas de souci — ce mot repart de zéro.");
  // Nothing was picked, so nothing is marked wrong.
  await expect(page.locator(".choice-option-wrong")).toHaveCount(0);
  await expect(markRightButton(page)).toHaveCount(0);
});

test("Chrono examen: « Je ne sais pas » is offered, counts as wrong, no override", async ({
  page
}) => {
  await openList(page, EXAM_LIST);
  await startMode(page, "Chrono examen");
  await expect(count(page)).toHaveText(/^1 \/ \d+$/);
  const total = Number((await count(page).innerText()).split("/")[1].trim());

  for (let question = 0; question < total; question += 1) {
    await readPrompt(page);
    await dontKnowButton(page).click();
    await expect(feedback(page)).toContainText("Réponse :");
    await expect(feedback(page)).toContainText("Pas de souci — ce mot repart de zéro.");
    await expect(markRightButton(page)).toHaveCount(0);
    // No retry in an exam: the series keeps its length.
    await expect(count(page)).toHaveText(`${question + 1} / ${total}`);
    const finished = await advance(page);
    expect(finished).toBe(question === total - 1);
  }

  await expect(page.getByText(`0 bonne réponse sur ${total}`)).toBeVisible();

  const stored = await page.evaluate((listId) => {
    const raw = window.localStorage.getItem("worddeck.v1.lists");
    const lists = (raw ? JSON.parse(raw) : []) as Array<{
      id: string;
      items: Array<{ box: number }>;
      testHistory: Array<{
        mode: string;
        attempts: Array<{ isCorrect: boolean; dontKnow?: boolean }>;
      }>;
    }>;
    return lists.find((list) => list.id === listId) ?? null;
  }, EXAM_LIST.id);
  expect(stored).not.toBeNull();
  const [entry] = stored!.testHistory;
  expect(entry.mode).toBe("exam");
  expect(entry.attempts).toHaveLength(total);
  expect(entry.attempts.every((attempt) => !attempt.isCorrect && attempt.dontKnow)).toBe(
    true
  );
  // Every asked card is back at box 0.
  expect(stored!.items.filter((item) => item.box === 0)).toHaveLength(total);
});
