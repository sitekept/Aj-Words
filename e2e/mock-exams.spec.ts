import { expect, test, type Page } from "@playwright/test";
import { gotoHome, seedExamChoice } from "./helpers";

// « Examens blancs » (lib/mock-exams.ts): three timed mocks in the official
// format plus « Examen complet » per exam, answered blind and corrected on the
// score screen. And the light / dark theme (lib/theme.ts).

const mockCard = (page: Page, title: string) =>
  page.locator(".mock-card").filter({ hasText: title });

const startMock = async (page: Page, title: string) => {
  await mockCard(page, title).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /l’examen$/ }).click();
  await expect(page.locator(".question-card h2")).toBeVisible();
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
    await expect(mockCard(page, title)).toContainText("11 questions · 14 min");
  }
  await expect(mockCard(page, "Examen complet")).toContainText(/\d+ questions · \d+ h/);

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await page.getByRole("button", { name: /^YAEL\b/ }).click();
  for (const title of ["Examen blanc 1", "Examen blanc 2", "Examen blanc 3"]) {
    await expect(mockCard(page, title)).toContainText("22 questions · 21 min");
  }
  await expect(mockCard(page, "Examen complet")).toBeVisible();
});

test("a mock is timed, answered blind, and scored at the end", async ({ page }) => {
  await gotoHome(page);
  await startMock(page, "Examen blanc 1");

  await expect(page.getByRole("heading", { name: "Examen blanc 1" })).toBeVisible();
  await expect(page.locator(".exam-timer")).toContainText(/1[34]:\d\d/);
  await expect(page.locator(".study-count")).toHaveText("1 / 11");

  // No verdict after an answer: the next question comes at once.
  await answerFirstOption(page);
  await expect(page.locator(".study-count")).toHaveText("2 / 11");
  await expect(page.locator(".answer-feedback")).toHaveCount(0);

  for (let question = 2; question <= 11; question += 1) {
    await answerFirstOption(page);
  }

  await expect(page.getByRole("heading", { name: "Résultat" })).toBeVisible();
  await expect(page.getByText(/bonnes? réponses? sur 11/)).toBeVisible();

  await page.locator(".brand-button").click();
  await expect(mockCard(page, "Examen blanc 1")).toContainText(/Dernier\s*:\s*\d+\/11/);
});

test("a mock resumes after a reload, clock included", async ({ page }) => {
  await gotoHome(page);
  await startMock(page, "Examen blanc 2");
  await answerFirstOption(page);
  await expect(page.locator(".study-count")).toHaveText("2 / 11");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Listes de mots" })).toBeVisible();
  await expect(mockCard(page, "Examen blanc 2")).toContainText("En cours");

  await mockCard(page, "Examen blanc 2").click();
  await page.getByRole("dialog").getByRole("button", { name: "Reprendre l’examen" }).click();
  await expect(page.locator(".study-count")).toHaveText("2 / 11");
  await expect(page.locator(".exam-timer")).toContainText(/1[34]:\d\d/);
});

test("the three mocks ask different questions", async ({ page }) => {
  await gotoHome(page);
  const firstPrompts: string[] = [];
  for (const title of ["Examen blanc 1", "Examen blanc 2", "Examen blanc 3"]) {
    await startMock(page, title);
    firstPrompts.push((await page.locator(".question-card h2").textContent()) ?? "");
    await page.locator(".brand-button").click();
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
