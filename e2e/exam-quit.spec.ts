import { expect, test, type Page } from "@playwright/test";
import { gotoHome, readPrompt, startMode } from "./helpers";

// « Quitter l'examen »: the timed modes (« Chrono examen », « Examen de
// test ») offer a labelled way out next to the ✕, behind a confirmation.
// Confirmed, the run is abandoned: a Chrono examen series is dropped (the next
// one starts afresh, no history entry), a mock exam leaves to the library and,
// as always, saves nothing. « Continuer l'examen » (or Escape) changes nothing.

const EXAM_LIST = { id: "e2e-quit-amirnet", title: "E2E Quitter chrono" };
const SERIES_LENGTH = 8; // EXAMS.amirnet.seriesLength

const WORDS = [
  { word: "to assess", translation: "évaluer" },
  { word: "to enhance", translation: "améliorer" },
  { word: "to imply", translation: "sous-entendre" },
  { word: "to yield", translation: "produire" },
  { word: "to acquire", translation: "acquérir" },
  { word: "to claim", translation: "affirmer" },
  { word: "to decline", translation: "refuser" },
  { word: "to foster", translation: "favoriser" },
  { word: "to grant", translation: "accorder" },
  { word: "to reveal", translation: "révéler" }
];
const ANSWERS = new Map(WORDS.map((pair) => [pair.word, pair.translation]));

const SEEDED_LISTS = [
  {
    ...EXAM_LIST,
    language: "Anglais / Français",
    exam: "amirnet",
    items: WORDS.map((pair, index) => ({ id: `quit-${index}`, ...pair })),
    testHistory: []
  }
];

const seedLists = async (page: Page) => {
  // Only once: a reload must see whatever the app saved since.
  await page.addInitScript((lists) => {
    if (!window.localStorage.getItem("worddeck.v1.lists")) {
      window.localStorage.setItem("worddeck.v1.lists", JSON.stringify(lists));
    }
  }, SEEDED_LISTS);
};

const openExamList = async (page: Page) => {
  await page.goto(`/?list=${EXAM_LIST.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: EXAM_LIST.title })
  ).toBeVisible();
};

const count = (page: Page) => page.locator(".study-count");
const quitExamButton = (page: Page) =>
  page.getByRole("button", { name: "Quitter l'examen", exact: true });
const quitDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Quitter l'examen ?" });

/** Picks the right option for the displayed prompt and checks it. */
const answerRight = async (page: Page) => {
  const prompt = await readPrompt(page);
  const answer = ANSWERS.get(prompt);
  expect(answer, `answer for "${prompt}"`).toBeDefined();
  await page.locator(".choice-grid").getByRole("radio", { name: answer, exact: true }).click();
  await page.getByRole("button", { name: "Valider", exact: true }).click();
  await expect(page.locator(".answer-feedback")).toContainText("Correct");
};

const storedExamList = (page: Page) =>
  page.evaluate((listId) => {
    const raw = window.localStorage.getItem("worddeck.v1.lists");
    const lists = (raw ? JSON.parse(raw) : []) as Array<{
      id: string;
      items: Array<{ id: string; attempts: number }>;
      testHistory: unknown[];
    }>;
    return lists.find((list) => list.id === listId) ?? null;
  }, EXAM_LIST.id);

const storedSessionKeys = (page: Page) =>
  page.evaluate(() =>
    Object.keys(JSON.parse(window.localStorage.getItem("ajwords.v1.quizSessions") ?? "{}"))
  );

/** Every localStorage key and value: the « nothing saved » yardstick. */
const storageSnapshot = (page: Page) =>
  page.evaluate(() => {
    const entries: Record<string, string | null> = {};
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)!;
      entries[key] = window.localStorage.getItem(key);
    }
    return entries;
  });

/** The snapshot once the app has stopped writing (hydration autosaves). */
const settledSnapshot = async (page: Page) => {
  let previous = await storageSnapshot(page);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await page.waitForTimeout(150);
    const next = await storageSnapshot(page);
    if (JSON.stringify(next) === JSON.stringify(previous)) {
      return next;
    }
    previous = next;
  }
  return previous;
};

test.describe("« Chrono examen »", () => {
  test.beforeEach(async ({ page }) => {
    await seedLists(page);
  });

  test("« Continuer l'examen » and Escape keep the same series and question", async ({
    page
  }) => {
    await openExamList(page);
    await startMode(page, "Chrono examen");
    await answerRight(page);
    await page.getByRole("button", { name: "Suivant", exact: true }).click();
    await expect(count(page)).toHaveText(`2 / ${SERIES_LENGTH}`);
    const prompt = await readPrompt(page);

    // The ✕ stays, next to the new button.
    await expect(
      page.getByRole("button", { name: "Quitter l'exercice", exact: true })
    ).toBeVisible();
    await expect(quitExamButton(page)).toBeVisible();

    await quitExamButton(page).click();
    const dialog = quitDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("La série s’arrête ici");
    await expect(dialog).toContainText("restent comptées dans tes révisions");
    // The clock does not stop for the dialog.
    await expect(dialog).toContainText("Le chrono continue de tourner");

    await dialog.getByRole("button", { name: "Continuer l'examen", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(count(page)).toHaveText(`2 / ${SERIES_LENGTH}`);
    expect(await readPrompt(page)).toBe(prompt);

    await quitExamButton(page).click();
    await expect(quitDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(quitDialog(page)).toBeHidden();
    await expect(count(page)).toHaveText(`2 / ${SERIES_LENGTH}`);
    expect(await readPrompt(page)).toBe(prompt);
    await expect(page.getByRole("timer")).toBeVisible();
  });

  test("quitting drops the series: back on the list, a fresh series next time", async ({
    page
  }) => {
    await openExamList(page);
    await startMode(page, "Chrono examen");
    await answerRight(page);
    await page.getByRole("button", { name: "Suivant", exact: true }).click();
    await expect(count(page)).toHaveText(`2 / ${SERIES_LENGTH}`);
    // Checked but not « Suivant »-ed: it counts, as the dialog says.
    await answerRight(page);
    expect(await storedSessionKeys(page)).toContain(`${EXAM_LIST.id}:exam`);

    await quitExamButton(page).click();
    await quitDialog(page).getByRole("button", { name: "Quitter", exact: true }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: EXAM_LIST.title })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Résultat" })).toHaveCount(0);
    expect(await storedSessionKeys(page)).not.toContain(`${EXAM_LIST.id}:exam`);

    const stored = await storedExamList(page);
    expect(stored).not.toBeNull();
    // Both checked answers reached the SRS; no result was written.
    expect(stored!.items.filter((card) => card.attempts > 0)).toHaveLength(2);
    expect(stored!.testHistory).toHaveLength(0);

    await startMode(page, "Chrono examen");
    await expect(count(page)).toHaveText(`1 / ${SERIES_LENGTH}`);
    await expect(page.locator(".answer-feedback")).toHaveCount(0);
  });

  test("time running out with the dialog open still ends on the score", async ({
    page
  }) => {
    await page.clock.install();
    await openExamList(page);
    await startMode(page, "Chrono examen");
    await answerRight(page);

    await quitExamButton(page).click();
    await expect(quitDialog(page)).toBeVisible();
    await page.clock.fastForward((SERIES_LENGTH * 60 + 2) * 1000);

    await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
    await expect(quitDialog(page)).toHaveCount(0);
    await expect(page.locator(".exam-timeout-notice")).toContainText("Temps écoulé");
    await expect(page.getByText(`1 bonne réponse sur ${SERIES_LENGTH}`)).toBeVisible();
    // The background is usable again.
    await page.getByRole("button", { name: "Retour à la liste", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: EXAM_LIST.title })
    ).toBeVisible();
  });
});

test("« Examen de test »: quitting leaves to the library and saves nothing", async ({
  page
}) => {
  await gotoHome(page);
  const before = await settledSnapshot(page);

  await page.getByRole("button", { name: "Examen de test — AMIRNET", exact: true }).click();
  await expect(count(page)).toHaveText("1 / 20");
  await page.getByRole("button", { name: "Je ne sais pas", exact: true }).click();
  await page.getByRole("button", { name: "Suivant", exact: true }).click();
  await expect(count(page)).toHaveText("2 / 20");

  await quitExamButton(page).click();
  const dialog = quitDialog(page);
  await expect(dialog).toContainText(
    "Ta progression dans cet examen sera perdue et aucune note ne sera calculée."
  );
  await dialog.getByRole("button", { name: "Continuer l'examen", exact: true }).click();
  await expect(count(page)).toHaveText("2 / 20");

  await quitExamButton(page).click();
  await quitDialog(page).getByRole("button", { name: "Quitter", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await expect(page.getByText(/Score estimé/)).toHaveCount(0);
  expect(await storageSnapshot(page)).toEqual(before);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  expect(await storageSnapshot(page)).toEqual(before);
});
