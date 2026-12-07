import { expect, test, type Page } from "@playwright/test";
import {
  answerMapFor,
  createListWithTerms,
  feedback,
  gotoHome,
  readPrompt,
  startMode,
  submitWrittenAnswer,
  type WordPair
} from "./helpers";

// Written answers are checked strictly, word by word (lib/answer-matching.ts):
// no typo tolerance, but accents, case, edge punctuation and synonyms are still
// forgiven. A miss shows a per-word diff; « J'avais raison » is the way out.

const WORDS: WordPair[] = [
  { word: "realize", translation: "se rendre compte" },
  { word: "dog", translation: "chien" },
  { word: "notice", translation: "prendre conscience" },
  { word: "despite", translation: "malgré" },
  { word: "big", translation: "grand, gros" }
];

const diff = (page: Page) => page.locator(".answer-diff");
const retryBadge = (page: Page) => page.locator(".quiz-retry-badge");

test("strict per-word spelling: typos and missing words are misses, accents and synonyms are not", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Orthographe", WORDS);
  await startMode(page, "Quiz écrit");

  const answers = answerMapFor(WORDS);
  const checked = new Set<string>();

  for (let step = 0; step < 12; step += 1) {
    const prompt = await readPrompt(page);

    if ((await retryBadge(page).count()) || checked.has(prompt)) {
      // A missed card coming back: just answer it.
      await submitWrittenAnswer(page, answers.get(prompt) ?? "");
      await expect(feedback(page)).toContainText("Correct");
    } else if (prompt === "realize") {
      // « ce » for « se »: one wrong word, misspelled; the two others match.
      await submitWrittenAnswer(page, "ce rendre compte");
      await expect(feedback(page)).toContainText("Réponse : se rendre compte");
      await expect(diff(page).locator(".diff-word-misspelled")).toHaveCount(1);
      await expect(
        diff(page).locator(".diff-word-misspelled .diff-word-expected")
      ).toHaveText("se");
      await expect(diff(page).locator(".diff-word-match")).toHaveText([
        "rendre",
        "compte"
      ]);

      // « J'avais raison » turns the miss into a correct answer.
      await page.getByRole("button", { name: "J'avais raison" }).click();
      await expect(feedback(page)).toContainText("Correct");
      await expect(diff(page)).toHaveCount(0);
    } else if (prompt === "dog") {
      // A one-letter typo is no longer tolerated.
      await submitWrittenAnswer(page, "chiem");
      await expect(feedback(page)).toHaveClass(/wrong/);
      await expect(feedback(page)).toContainText("Réponse : chien");
      const misspelled = diff(page).locator(".diff-word-misspelled");
      await expect(misspelled).toHaveCount(1);
      await expect(misspelled.locator(".diff-word-expected")).toHaveText("chien");
      await expect(page.getByRole("button", { name: "J'avais raison" })).toBeVisible();
    } else if (prompt === "notice") {
      // A missing word is pointed out as missing.
      await submitWrittenAnswer(page, "conscience");
      await expect(feedback(page)).toContainText("Réponse : prendre conscience");
      await expect(diff(page).locator(".diff-word-missing")).toHaveText("prendre");
      await expect(diff(page).locator(".diff-word-match")).toHaveText("conscience");
    } else if (prompt === "despite") {
      // Accents and case are still forgiven.
      await submitWrittenAnswer(page, "MALGRE");
      await expect(feedback(page)).toContainText("Correct");
      await expect(diff(page)).toHaveCount(0);
    } else if (prompt === "big") {
      // One synonym of a comma-separated list is enough.
      await submitWrittenAnswer(page, "gros");
      await expect(feedback(page)).toContainText("Correct");
    }
    checked.add(prompt);

    const finish = page.getByRole("button", { name: "Terminer" });
    if (await finish.count()) {
      await finish.click();
      break;
    }
    await page.getByRole("button", { name: "Suivant" }).click();
    await expect(feedback(page)).toBeHidden();
  }

  expect([...checked].sort()).toEqual(WORDS.map((pair) => pair.word).sort());
  // Two real misses (the typo and the missing word); the override counted.
  await expect(page.getByText("3 bonnes réponses sur 5")).toBeVisible();
});
