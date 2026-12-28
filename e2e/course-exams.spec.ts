import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { openAllCourses, seedExamChoice, seedLocale } from "./helpers";

// The exams of a course (lib/course-exams.ts): inside the micro-economics
// block, one clock for the whole paper, five options, the shared data above
// the question, « Passer », blind until the explained correction. Selected by
// structure and by the papers' own content, so the wording stays free.
test.use({ storageState: { cookies: [], origins: [] } });

type Locale = "fr" | "he";
const PAPER = "micro-2026-a";
const paper = JSON.parse(
  readFileSync(join(process.cwd(), "lib", "course-exams", `${PAPER}.json`), "utf8")
);
const total: number = paper.questions.length;

const openExam = async (page: Page, locale: Locale) => {
  await seedLocale(page, locale);
  await seedExamChoice(page, "perso");
  await page.goto("/");
  await openAllCourses(page);
  await page.locator(".course-exams > summary").click();
  await page.locator(".course-exams .mock-card").filter({ hasText: paper.title[locale] }).click();
  await page.getByRole("dialog").locator("button").last().click();
  await expect(page.locator(".quiz-prompt h2")).toBeVisible();
};

const count = (page: Page) => page.locator(".study-count").first();
const submit = (page: Page) => page.locator(".quiz-actions button[type=submit]");
const skip = (page: Page) => page.locator(".quiz-actions button[type=button]");

const expectNoSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0);

for (const locale of ["fr", "he"] as const) {
  test(`a course exam is taken to its correction (${locale})`, async ({ page }) => {
    test.setTimeout(90_000);
    await openExam(page, locale);
    await expect(page.locator(".exam-timer")).toContainText(/1(49|50):\d\d|2:[23]\d:\d\d/);

    // The first question is left for the end.
    const first = await page.locator(".quiz-prompt h2").innerText();
    await skip(page).click();
    await expect(page.locator(".quiz-prompt h2")).not.toHaveText(first);
    await expect(count(page)).toHaveText(`1 / ${total}`);

    for (let index = 1; index <= total; index += 1) {
      await expect(count(page)).toHaveText(`${index} / ${total}`);
      await expect(page.getByRole("radio")).toHaveCount(5);
      expect(await page.locator(".question-card").innerText()).not.toMatch(/\$[^$]+\$/);
      await expectNoSidewaysScroll(page);
      if (index === 2) {
        // The third question of the paper waits too, behind the first.
        await skip(page).click();
        await expect(page.locator(".exam-context-earlier")).toHaveCount(0);
      }
      if (index === total - 1) {
        await expect(page.locator(".quiz-prompt h2")).toHaveText(first);
      }
      if (index === total) {
        // Out of order, it comes with the two questions it may rely on.
        await expect(page.locator(".exam-context-earlier li")).toHaveCount(2);
        await expect(skip(page)).toHaveCount(0);
      }
      await page.getByRole("radio").first().click();
      await submit(page).click();
      await expect(page.locator(".answer-feedback")).toHaveCount(0);
    }

    // Every question corrected and explained, in the paper's order.
    await expect(page.locator(".score-ring")).toBeVisible();
    await expect(page.locator(".exam-correction-item")).toHaveCount(total);
    await expect(page.locator(".exam-correction-note")).toHaveCount(total);
    await expect(page.locator(".exam-correction-item .exam-context")).toHaveCount(
      paper.groups.length
    );
    await expect(page.locator(".exam-correction-item").first()).toContainText(
      first.replace(/\s+/g, " ").slice(0, 12)
    );
    await expectNoSidewaysScroll(page);

    // Nothing goes to the lists: no word to review appears.
    await page.locator(".study-exit").click();
    await expect(page.locator(".due-badge")).toHaveCount(0);
    await expect(
      page.locator(".course-exams .mock-card").filter({ hasText: paper.title[locale] })
    ).toContainText(new RegExp(`\\d+/${total}`));
  });
}

test("a course exam is paused by leaving, resumed after a reload, and stopped", async ({
  page
}) => {
  await openExam(page, "fr");
  await page.getByRole("radio").first().click();
  await submit(page).click();
  await expect(count(page)).toHaveText(`2 / ${total}`);
  const second = await page.locator(".quiz-prompt h2").innerText();
  const options = await page.getByRole("radio").allInnerTexts();
  await page.locator(".study-exit").click();

  await page.reload();
  await openAllCourses(page);
  await page.locator(".course-exams > summary").click();
  const card = page.locator(".course-exams .mock-card").filter({ hasText: paper.title.fr });
  await expect(card).toContainText("En pause");
  await card.click();
  await page.getByRole("button", { name: "Reprendre l’examen" }).click();
  await page.getByRole("button", { name: "Reprendre", exact: true }).click();
  await expect(page.locator(".quiz-prompt h2")).toHaveText(second);
  expect(await page.getByRole("radio").allInnerTexts()).toEqual(options);

  await page.locator(".exam-stop-link").click();
  await page.getByRole("button", { name: "Arrêter et voir le résultat" }).click();
  await expect(page.locator(".exam-correction-item")).toHaveCount(total);
  await expect(page.locator(".exam-correction-item").nth(5)).toContainText("Non répondue");
});
