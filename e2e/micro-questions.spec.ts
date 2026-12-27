import { expect, test, type Page } from "@playwright/test";
import { frenchTitleOf, hebrewCards, hebrewTitleOf, seedExamChoice, seedLocale } from "./helpers";

// The micro-economics course: question lists (`termFirst`, lib/builtin-catalogue.ts).
// One direction, term → meaning; flashcards and multiple choice only, in every
// mode and both languages; a graph is only ever offered among graphs. Selected
// by structure, so the Hebrew wording stays free to change.
test.use({ storageState: { cookies: [], origins: [] } });

const LISTS = [
  "perso-micro-fpp",
  "perso-micro-production",
  "perso-micro-couts-profit",
  "perso-micro-demande",
  "perso-micro-marche",
  "perso-micro-elasticites"
];

const open = async (page: Page, locale: "fr" | "he", listId: string) => {
  await seedLocale(page, locale);
  await seedExamChoice(page, "perso");
  await page.goto(`/?list=${listId}`);
};

/** Plays the exercise in progress to its score: every question is a choice of four. */
const playToTheEnd = async (page: Page) => {
  let graphs = 0;
  let questions = 0;
  const options = page.getByRole("radio");
  const score = page.locator(".score-ring");
  while (!(await score.isVisible())) {
    await expect(options).toHaveCount(4);
    await expect(page.locator("#written-answer")).toHaveCount(0);
    const card = page.locator(".question-card");
    // Rendered, never the source.
    const text = await card.innerText();
    expect(text).not.toContain("[[fig:");
    expect(text).not.toMatch(/\$[^$]+\$/);
    const drawn = await options.locator("svg.rich-figure").count();
    expect([0, 4], "graphs are offered among graphs").toContain(drawn);
    if (drawn) {
      graphs += 1;
      const pictures = await options.locator("svg.rich-figure").evaluateAll((all) =>
        all.map((svg) => svg.innerHTML)
      );
      expect(new Set(pictures).size, "four different graphs").toBe(4);
    }
    // Nothing is cut off or pushes the page sideways.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
    const before = await page.locator(".study-count").first().innerText();
    await options.first().click();
    await page.locator(".quiz-actions button[type=submit]").click();
    await expect(page.locator(".answer-feedback")).toBeVisible();
    await expect(page.locator(".answer-explanation")).toBeVisible();
    await page.locator(".quiz-actions button").last().click();
    questions += 1;
    await expect
      .poll(async () =>
        (await score.isVisible()) ||
        (await page.locator(".study-count").first().innerText()) !== before
      )
      .toBe(true);
  }
  return { graphs, questions };
};

for (const locale of ["fr", "he"] as const) {
  for (const listId of LISTS) {
    test(`${listId} (${locale}): multiple choice from start to end, nothing to type`, async ({
      page
    }) => {
      test.setTimeout(120_000);
      await open(page, locale, listId);
      await expect(page.locator("#detail-title")).toHaveText(
        locale === "fr" ? frenchTitleOf(listId) : hebrewTitleOf(listId)
      );
      const cards = hebrewCards(listId);
      await expect(page.locator(".word-row")).toHaveCount(cards.length);
      // One direction only, and no written quiz.
      await expect(page.locator(".quiz-direction-toggle")).toHaveCount(0);
      const modes = page.locator(".mode-grid > button");
      await expect(modes).toHaveCount(4);
      // The last mode, « Tout réviser », asks every card.
      await modes.last().click();
      const { graphs, questions } = await playToTheEnd(page);
      expect(questions).toBeGreaterThanOrEqual(cards.length);
      const withGraphs = cards.filter((card) => card.word.startsWith("[[fig:")).length;
      expect(graphs).toBeGreaterThanOrEqual(withGraphs);
    });
  }

  test(`the retired list is nowhere, not even by its link (${locale})`, async ({ page }) => {
    await open(page, locale, "perso-micro-monopole");
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator(".library-course-toggle").first()).toBeVisible();
    await expect(page.locator("#detail-title")).toHaveCount(0);
  });

  test(`flashcards show the question first, then the answer alone (${locale})`, async ({ page }) => {
    await open(page, locale, "perso-micro-elasticites");
    await page.locator(".mode-grid > button").nth(1).click();
    const front = page.locator(".flashcard-front");
    await expect(front).toBeVisible();
    const words = hebrewCards("perso-micro-elasticites");
    expect(words.length).toBeGreaterThan(5);
    await page.locator(".flashcard").first().click();
    await expect(page.locator(".flashcard-back")).toBeVisible();
  });
}
