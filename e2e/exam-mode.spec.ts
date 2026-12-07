import { expect, test, type Page } from "@playwright/test";
import { readPrompt, startMode } from "./helpers";

// The timed « Chrono examen » mode and gap-fill (cloze) cards as multiple
// choice. Lists are seeded straight into storage, in the shape loadLists reads
// back: the creation modal has no `exam` field (exam lists are curated in the
// bundle), and the timed mode is only offered for a list that has one.

const EXAM_LIST_ID = "e2e-exam-amirnet";
const EXAM_LIST_TITLE = "E2E Amirnet chrono";
const EXAM_LIST = { id: EXAM_LIST_ID, title: EXAM_LIST_TITLE };
const PLAIN_LIST = { id: "e2e-plain", title: "E2E Sans examen" };
const FLASH_LIST = { id: "e2e-flash", title: "E2E Cartes à trous" };
const SERIES_LENGTH = 8; // EXAMS.amirnet.seriesLength
const SERIES_SECONDS = SERIES_LENGTH * 60; // 60 s per question

const CLOZE = [
  { word: "reluctant", translation: "She was ____ to admit her mistake.", note: "réticent" },
  { word: "abundant", translation: "Fresh water is ____ in this region.", note: "abondant" },
  { word: "obscure", translation: "The origin of the custom remains ____.", note: "obscur" },
  { word: "candid", translation: "He gave a ____ account of the events.", note: "franc" },
  { word: "feasible", translation: "The plan is ambitious but ____.", note: "réalisable" },
  { word: "hostile", translation: "The crowd grew ____ after the decision.", note: "hostile" },
  { word: "vague", translation: "His answer was too ____ to be useful.", note: "vague" },
  { word: "rigid", translation: "The rules are too ____ for real life.", note: "rigide" },
  { word: "frugal", translation: "They lived a ____ life in the village.", note: "économe" }
];

const PLAIN = [
  { word: "to assess", translation: "évaluer" },
  { word: "to enhance", translation: "améliorer" },
  { word: "to imply", translation: "sous-entendre" },
  { word: "to yield", translation: "produire" }
];

/** Prompt (as displayed: blanks normalized to six underscores) → answer. */
const ANSWERS = new Map<string, string>([
  ...CLOZE.map((card) => [card.translation.replace(/_{2,}/g, "______"), card.word] as const),
  ...PLAIN.map((card) => [card.word, card.translation] as const)
]);

const item = (
  id: string,
  card: { word: string; translation: string; note?: string }
) => ({ id, ...card });

const SEEDED_LISTS = [
  {
    id: EXAM_LIST_ID,
    title: EXAM_LIST_TITLE,
    language: "Anglais / Français",
    exam: "amirnet",
    items: [
      ...CLOZE.map((card, index) => item(`cloze-${index}`, card)),
      ...PLAIN.map((card, index) => item(`plain-${index}`, card))
    ],
    testHistory: []
  },
  {
    ...PLAIN_LIST,
    language: "Anglais / Français",
    items: PLAIN.map((card, index) => item(`p-${index}`, card)),
    testHistory: []
  },
  {
    ...FLASH_LIST,
    language: "Anglais / Français",
    items: [item("f-0", CLOZE[0])],
    testHistory: []
  }
];

const seedLists = async (page: Page) => {
  // Init scripts run again on every reload: seed only once, so a reload sees
  // whatever the app saved since.
  await page.addInitScript((lists) => {
    if (!window.localStorage.getItem("worddeck.v1.lists")) {
      window.localStorage.setItem("worddeck.v1.lists", JSON.stringify(lists));
    }
  }, SEEDED_LISTS);
};

// By URL (?list=), not by clicking a library card: the app reopens the last
// list on load, and below 760px that hides the library altogether.
const openList = async (page: Page, list: { id: string; title: string }) => {
  await page.goto(`/?list=${list.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: list.title })
  ).toBeVisible();
};

const choiceOptions = (page: Page) =>
  page.locator(".choice-grid").getByRole("radio");

const timer = (page: Page) => page.getByRole("timer");

/** Seconds shown by the countdown (mm:ss). */
const timerSeconds = async (page: Page) => {
  const text = (await timer(page).innerText()).trim();
  const match = /(\d{2}):(\d{2})/.exec(text);
  expect(match, `timer text "${text}"`).not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
};

/** Picks the right option for the displayed prompt and checks it. */
const answerCurrentQuestion = async (page: Page) => {
  const prompt = await readPrompt(page);
  const answer = ANSWERS.get(prompt);
  expect(answer, `answer for "${prompt}"`).toBeDefined();
  await page.locator(".choice-grid").getByRole("radio", { name: answer, exact: true }).click();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.locator(".answer-feedback")).toContainText("Correct");
  return prompt;
};

/** Per-card progress of the exam list, read straight from storage. */
const storedExamList = (page: Page) =>
  page.evaluate((listId) => {
    const raw = window.localStorage.getItem("worddeck.v1.lists");
    const lists = (raw ? JSON.parse(raw) : []) as Array<{
      id: string;
      items: Array<{ id: string; attempts: number; box: number; lastTestedAt?: string }>;
      testHistory: Array<{ mode: string; attempts: unknown[]; unanswered?: number; total: number }>;
    }>;
    return lists.find((list) => list.id === listId) ?? null;
  }, EXAM_LIST_ID);

test.beforeEach(async ({ page }) => {
  await seedLists(page);
});

test("« Chrono examen » is offered only for a list prepared for an exam", async ({
  page
}) => {
  await openList(page, EXAM_LIST);
  await expect(
    page.getByRole("button", { name: "Chrono examen", exact: true })
  ).toBeVisible();

  await openList(page, PLAIN_LIST);
  await expect(
    page.getByRole("button", { name: "Quiz écrit", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Chrono examen", exact: true })
  ).toHaveCount(0);
});

test("an exam series asks gap-fill sentences as four-option questions", async ({
  page
}) => {
  await openList(page, EXAM_LIST);
  await startMode(page, "Chrono examen");

  await expect(page.getByRole("heading", { level: 1, name: "Chrono examen" })).toBeVisible();
  await expect(page.locator(".study-count")).toHaveText(`1 / ${SERIES_LENGTH}`);
  await expect(timer(page)).toBeVisible();

  // Order is random: walk the series until a gap-fill question shows up
  // (9 of the 13 cards are gap-fills, so one comes up almost at once).
  let checkedCloze = false;
  for (let question = 0; question < SERIES_LENGTH && !checkedCloze; question += 1) {
    const prompt = await readPrompt(page);
    if (prompt.includes("______")) {
      await expect(page.getByText("Complète la phrase")).toBeVisible();
      await expect(choiceOptions(page)).toHaveCount(4);
      const options = await choiceOptions(page).allInnerTexts();
      const answer = ANSWERS.get(prompt) ?? "";
      expect(options.map((option) => option.trim())).toContain(answer);
      // Distractors are other cards' words — never a sentence.
      expect(options.every((option) => !option.includes("____"))).toBe(true);
      // No typed input on a choice question.
      await expect(page.getByLabel("Réponse", { exact: true })).toHaveCount(0);
      checkedCloze = true;
    } else {
      await answerCurrentQuestion(page);
      await page.getByRole("button", { name: "Suivant" }).click();
      await expect(page.locator(".answer-feedback")).toBeHidden();
    }
  }
  expect(checkedCloze).toBe(true);
});

test("time-up ends the series and records only the answered questions", async ({
  page
}) => {
  await page.clock.install();
  await openList(page, EXAM_LIST);
  await startMode(page, "Chrono examen");

  expect(await timerSeconds(page)).toBeGreaterThanOrEqual(SERIES_SECONDS - 2);

  // One question answered; its "Suivant" deliberately not clicked: a checked
  // answer counts as answered when the clock runs out.
  const answeredPrompt = await answerCurrentQuestion(page);
  const answeredId = SEEDED_LISTS[0].items.find(
    (card) => card.translation.replace(/_{2,}/g, "______") === answeredPrompt ||
      card.word === answeredPrompt
  )?.id;

  await page.clock.fastForward((SERIES_SECONDS + 2) * 1000);

  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(page.locator(".exam-timeout-notice")).toContainText("Temps écoulé");
  await expect(page.getByText(`1 bonne réponse sur ${SERIES_LENGTH}`)).toBeVisible();
  await expect(
    page.getByText(`${SERIES_LENGTH - 1} questions non répondues`, { exact: true })
  ).toBeVisible();

  const stored = await storedExamList(page);
  expect(stored).not.toBeNull();
  const touched = stored!.items.filter((card) => card.attempts > 0);
  // Exactly the answered card moved; the seven cut off by the clock did not.
  expect(touched.map((card) => card.id)).toEqual([answeredId]);
  expect(stored!.items.filter((card) => card.lastTestedAt).length).toBe(1);

  const [entry] = stored!.testHistory;
  expect(entry.mode).toBe("exam");
  expect(entry.attempts).toHaveLength(1);
  expect(entry.unanswered).toBe(SERIES_LENGTH - 1);
  expect(entry.total).toBe(SERIES_LENGTH);

  // The quiz session is gone: starting again is a fresh, full-length series.
  await page.getByRole("button", { name: "Recommencer" }).click();
  await expect(page.locator(".study-count")).toHaveText(`1 / ${SERIES_LENGTH}`);
  expect(await timerSeconds(page)).toBeGreaterThanOrEqual(SERIES_SECONDS - 2);
});

test("a reload resumes the series with the time actually left", async ({ page }) => {
  await page.clock.install();
  await openList(page, EXAM_LIST);
  await startMode(page, "Chrono examen");
  await answerCurrentQuestion(page);
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(page.locator(".study-count")).toHaveText(`2 / ${SERIES_LENGTH}`);

  await page.clock.fastForward(3 * 60_000);
  const before = await timerSeconds(page);
  expect(before).toBeLessThanOrEqual(SERIES_SECONDS - 180);

  // The app reopens the last list after a reload.
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: EXAM_LIST_TITLE })
  ).toBeVisible();
  await startMode(page, "Chrono examen");

  // Same series, same question, and the clock kept its deadline.
  await expect(page.locator(".study-count")).toHaveText(`2 / ${SERIES_LENGTH}`);
  const after = await timerSeconds(page);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2);

  // Leave, let the deadline pass, come back: straight to the score.
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await page.clock.fastForward((SERIES_SECONDS + 5) * 1000);
  await startMode(page, "Chrono examen");
  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(
    page.getByText(`${SERIES_LENGTH - 1} questions non répondues`, { exact: true })
  ).toBeVisible();
});

test("an answer submitted after the deadline is not accepted", async ({ page }) => {
  await page.clock.install();
  await openList(page, EXAM_LIST);
  await startMode(page, "Chrono examen");

  const prompt = await readPrompt(page);
  await page
    .locator(".choice-grid")
    .getByRole("radio", { name: ANSWERS.get(prompt), exact: true })
    .click();

  // Freeze the timers, then move Date.now() past the deadline without firing
  // any: no tick has run, so the question is still on screen when "Valider"
  // is pressed — the window the deadline check in handleSubmit closes.
  // (A tick fired on the way to the pause point is harmless: still in time.)
  const now = (await page.evaluate(() => Date.now())) + 1000;
  await page.clock.pauseAt(now);
  await page.clock.setSystemTime(now + (SERIES_SECONDS + 1) * 1000);
  await expect(page.getByRole("button", { name: "Valider" })).toBeEnabled();
  await page.getByRole("button", { name: "Valider" }).click();

  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(
    page.getByText(`${SERIES_LENGTH} questions non répondues`, { exact: true })
  ).toBeVisible();
  const stored = await storedExamList(page);
  expect(stored!.items.filter((card) => card.attempts > 0)).toHaveLength(0);
});

test("the last minute turns the countdown urgent", async ({ page }) => {
  await page.clock.install();
  await openList(page, EXAM_LIST);
  await startMode(page, "Chrono examen");
  await expect(timer(page)).not.toHaveClass(/exam-timer-urgent/);

  await page.clock.fastForward((SERIES_SECONDS - 50) * 1000);
  await expect(timer(page)).toHaveClass(/exam-timer-urgent/);
  await expect(page.locator("p[aria-live='polite']").filter({ hasText: "minute" })).toHaveCount(1);
});

test("a gap-fill flashcard shows the sentence first, then the word and its meaning", async ({
  page,
  isMobile
}) => {
  await openList(page, FLASH_LIST);
  await startMode(page, "Cartes mémo");

  const front = page.locator(".flashcard-front");
  const back = page.locator(".flashcard-back");
  await expect(front).toContainText("Complète la phrase");
  await expect(front).toContainText("She was ______ to admit her mistake.");
  await expect(front).not.toContainText("reluctant");

  // Both faces are always in the DOM, so the text checks below only mean
  // something once the card has really turned.
  const card = page.getByRole("button", { name: "Afficher la réponse" });
  await expect(card).toHaveAttribute("aria-pressed", "false");
  if (isMobile) {
    await card.tap();
  } else {
    await card.click();
  }
  const flipped = page.getByRole("button", { name: "Afficher la phrase" });
  await expect(flipped).toHaveAttribute("aria-pressed", "true");
  await expect(flipped).toHaveClass(/is-flipped/);
  await expect(back).toContainText("reluctant");
  await expect(back).toContainText("réticent");
  await expect(back).not.toContainText("She was");
});
