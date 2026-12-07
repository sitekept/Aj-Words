import { expect, test, type Page } from "@playwright/test";
import { gotoHome, seedExamChoice } from "./helpers";

// « Examens blancs » (lib/mock-exams.ts): three timed mocks in the official
// format plus « Examen complet » per exam, answered blind and corrected on the
// score screen. AMIRNET mocks are timed per part (4 + 4 sentence completions,
// 3 + 3 restatements, 4 completions), each part waiting for « Commencer la partie ». A mock
// can be paused (the question is hidden) and stopped. And the light / dark
// theme (lib/theme.ts).

const mockCard = (page: Page, title: string) =>
  page.locator(".mock-card").filter({ hasText: title });

const startMock = async (page: Page, title: string) => {
  await mockCard(page, title).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /l’examen$/ }).click();
  await expect(page.locator(".quiz-prompt h2")).toBeVisible();
};

const answerFirstOption = async (page: Page) => {
  const before = await page.locator(".study-count").textContent();
  await page.locator(".choice-option").first().click();
  await page.getByRole("button", { name: "Valider" }).click();
  return before;
};

test("each exam offers three mocks and a full exam", async ({ page }) => {
  await gotoHome(page);

  await expect(page.getByRole("heading", { name: "Examens blancs" })).toBeVisible();
  for (const title of ["Examen blanc 1", "Examen blanc 2", "Examen blanc 3"]) {
    await expect(mockCard(page, title)).toContainText("18 questions · 24 min");
  }
  await expect(mockCard(page, "Examen complet")).toContainText(/\d+ questions · \d+ h/);

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^YAEL\b/ }).click();
  for (const title of ["Examen blanc 1", "Examen blanc 2", "Examen blanc 3"]) {
    await expect(mockCard(page, title)).toContainText("22 questions · 21 min");
  }
  await expect(mockCard(page, "Examen complet")).toBeVisible();
});

const startNextPart = async (page: Page, partLabel: string) => {
  await expect(page.locator(".exam-paused")).toContainText(partLabel);
  await expect(page.locator(".quiz-prompt")).toHaveCount(0);
  await page.getByRole("button", { name: "Commencer la partie" }).click();
  await expect(page.locator(".choice-option").first()).toBeVisible();
};

test("a mock is timed per part, answered blind, and scored at the end", async ({ page }) => {
  await gotoHome(page);
  await startMock(page, "Examen blanc 1");

  await expect(page.getByRole("heading", { name: "Examen blanc 1" })).toBeVisible();
  await expect(page.locator(".exam-part")).toHaveText(
    "Partie 1 sur 5 · Phrases à compléter"
  );
  await expect(page.locator(".exam-timer")).toContainText(/0[34]:\d\d/);
  await expect(page.locator(".study-count")).toHaveText("1 / 18");

  // No verdict after an answer: the next question comes at once.
  await answerFirstOption(page);
  await expect(page.locator(".study-count")).toHaveText("2 / 18");
  await expect(page.locator(".answer-feedback")).toHaveCount(0);

  for (let question = 2; question <= 4; question += 1) {
    await answerFirstOption(page);
  }
  // Part 2 waits, on its whole budget.
  await expect(page.locator(".exam-timer")).toContainText("04:00");
  await startNextPart(page, "Partie 2 sur 5");
  await expect(page.locator(".exam-part")).toContainText("Partie 2 sur 5");
  for (let question = 5; question <= 8; question += 1) {
    await answerFirstOption(page);
  }
  await expect(page.locator(".exam-timer")).toContainText("06:00");
  await startNextPart(page, "Partie 3 sur 5");
  await expect(page.locator(".exam-part")).toContainText("Reformulation");
  for (let question = 9; question <= 11; question += 1) {
    await answerFirstOption(page);
  }
  await startNextPart(page, "Partie 4 sur 5");
  for (let question = 12; question <= 14; question += 1) {
    await answerFirstOption(page);
  }
  await expect(page.locator(".exam-timer")).toContainText("04:00");
  await startNextPart(page, "Partie 5 sur 5");
  await expect(page.locator(".exam-part")).toContainText("Phrases à compléter");
  for (let question = 15; question <= 18; question += 1) {
    await answerFirstOption(page);
  }

  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(page.getByText(/bonnes? réponses? sur 18/)).toBeVisible();

  await page.getByRole("button", { name: "Retour aux listes", exact: true }).click();
  await expect(mockCard(page, "Examen blanc 1")).toContainText(/Dernier\s*:\s*\d+\/18/);
});

test("a mock resumes after a reload, clock included", async ({ page }) => {
  await gotoHome(page);
  await startMock(page, "Examen blanc 2");
  await answerFirstOption(page);
  await expect(page.locator(".study-count")).toHaveText("2 / 18");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await expect(mockCard(page, "Examen blanc 2")).toContainText("En cours");

  await mockCard(page, "Examen blanc 2").click();
  await page.getByRole("dialog").getByRole("button", { name: "Reprendre l’examen" }).click();
  await expect(page.locator(".study-count")).toHaveText("2 / 18");
  await expect(page.locator(".exam-timer")).toContainText(/0[34]:\d\d/);
});

test("a paused mock hides its question and stops its clock, even across the ✕", async ({
  page
}) => {
  await page.clock.install();
  await gotoHome(page);
  await startMock(page, "Examen blanc 3");
  const prompt = await page.locator(".quiz-prompt h2").textContent();

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Examen en pause" })).toBeVisible();
  await expect(page.locator(".choice-option")).toHaveCount(0);
  const frozen = await page.locator(".exam-timer").textContent();
  await page.clock.fastForward("05:00");
  await expect(page.locator(".exam-timer")).toHaveText(frozen ?? "");

  await page.getByRole("button", { name: "Reprendre" }).click();
  await expect(page.locator(".quiz-prompt h2")).toHaveText(prompt ?? "");

  // The ✕ pauses too, and the library says so.
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await expect(mockCard(page, "Examen blanc 3")).toContainText("En pause");
  await page.clock.fastForward("10:00");
  await mockCard(page, "Examen blanc 3").click();
  await page.getByRole("dialog").getByRole("button", { name: "Reprendre l’examen" }).click();
  await expect(page.getByRole("heading", { name: "Examen en pause" })).toBeVisible();
  await page.getByRole("button", { name: "Reprendre" }).click();
  await expect(page.locator(".quiz-prompt h2")).toHaveText(prompt ?? "");
  await expect(page.locator(".exam-timer")).toContainText(/0[34]:\d\d/);
});

test("a part whose time runs out is lost, and the next part waits", async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await startMock(page, "Examen blanc 1");
  await answerFirstOption(page);

  await page.clock.fastForward("04:01");
  await startNextPart(page, "Partie 2 sur 5");
  await expect(page.locator(".study-count")).toHaveText("5 / 18");
});

test("a mock can be stopped: answers are scored, the rest is unanswered", async ({ page }) => {
  await gotoHome(page);
  await startMock(page, "Examen blanc 2");
  await answerFirstOption(page);
  await answerFirstOption(page);

  await page.getByRole("button", { name: "Arrêter l’examen" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("16 questions sans réponse compteront comme fausses");
  await dialog.getByRole("button", { name: "Arrêter et voir le résultat" }).click();

  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(page.getByText("Examen arrêté")).toBeVisible();
  await expect(page.getByText("16 questions non répondues")).toBeVisible();
});

test("the three mocks ask different questions", async ({ page }) => {
  await gotoHome(page);
  const firstPrompts: string[] = [];
  for (const title of ["Examen blanc 1", "Examen blanc 2", "Examen blanc 3"]) {
    await startMock(page, title);
    firstPrompts.push((await page.locator(".quiz-prompt h2").textContent()) ?? "");
    await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  }
  expect(new Set(firstPrompts).size).toBe(3);
});

test.describe("theme", () => {
  test.use({ colorScheme: "dark" });

  test("follows the system, then the topbar button cycles light, dark, system", async ({
    page
  }) => {
    await seedExamChoice(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    expect(await theme()).toBe("dark");

    await page.getByRole("button", { name: "Thème : système (changer)" }).click();
    expect(await theme()).toBe("light");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
    expect(await theme()).toBe("light");

    await page.getByRole("button", { name: "Thème : clair (changer)" }).click();
    expect(await theme()).toBe("dark");
    await page.getByRole("button", { name: "Thème : sombre (changer)" }).click();
    expect(await theme()).toBe("dark");
    await expect(page.getByRole("button", { name: "Thème : système (changer)" })).toBeVisible();
  });
});
