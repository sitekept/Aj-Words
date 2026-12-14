import { expect, test } from "@playwright/test";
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

// The score screen with a long sentence (a gap-fill or a restatement card):
// the verdict badge keeps its own height beside a prompt of several lines, and
// a « Mots à revoir » pill of several lines keeps its text inside its outline.
// Both were designed for a single word and broke on a sentence.

const SENTENCE =
  "The factory released untreated waste into the river for over a decade; ____, most of the fish species that once lived there have disappeared.";
const CARDS: WordPair[] = [
  { word: "consequently", translation: SENTENCE },
  { word: "chat", translation: "cat" },
  { word: "chien", translation: "dog" },
  { word: "maison", translation: "house" }
];

test("a long sentence fits the correction badge and the review pill", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "E2E Phrase longue", CARDS);
  await startMode(page, "Quiz écrit");

  // The sentence and one short word are missed once each, so « Mots à revoir »
  // holds a pill of several lines and a pill of one. Each comes back as a
  // practice retry, answered right (a retry is not in the score).
  const answers = answerMapFor(CARDS.slice(1));
  const missed = new Set<string>();
  for (let guard = 0; guard < 12; guard += 1) {
    const prompt = await readPrompt(page);
    const right = prompt.includes("The factory") ? "consequently" : answers.get(prompt) ?? "";
    const miss = (right === "consequently" || right === "cat") && !missed.has(right);
    missed.add(right);
    await submitWrittenAnswer(page, miss ? "zzz" : right);
    const next = page.getByRole("button", { name: /^(Suivant|Terminer)$/ });
    const last = (await next.innerText()).trim() === "Terminer";
    await next.click();
    if (last) {
      break;
    }
    await expect(feedback(page)).toBeHidden();
  }
  await expect(page.locator(".score-ring")).toBeVisible();

  // The badge is as tall as its own line, however many lines the prompt takes.
  const card = page.locator(".attempt-card", { hasText: "The factory" });
  const prompt = await card.locator(".attempt-top strong").boundingBox();
  const badge = await card.locator(".attempt-result").boundingBox();
  expect(prompt!.height).toBeGreaterThan(40);
  expect(badge!.height).toBeLessThan(48);

  // Every line of every pill lies inside the pill's rounded outline: no corner
  // of a line box falls in the part a rounded corner cuts off.
  const pill = page.locator(".review-chips > span", { hasText: "The factory" });
  await expect(pill).toBeVisible();
  const outside = await page.locator(".review-chips > span").evaluateAll((pills) =>
    pills.flatMap((element) => {
      const box = element.getBoundingClientRect();
      const radius = Math.min(
        parseFloat(getComputedStyle(element).borderTopLeftRadius),
        box.height / 2,
        box.width / 2
      );
      const range = document.createRange();
      range.selectNodeContents(element);
      return Array.from(range.getClientRects())
        .filter((line) =>
          [
            [line.left, line.top],
            [line.right, line.top],
            [line.left, line.bottom],
            [line.right, line.bottom]
          ].some(([x, y]) => {
            const dx = Math.min(x - box.left, box.right - x);
            const dy = Math.min(y - box.top, box.bottom - y);
            if (dx < 0 || dy < 0) {
              return true;
            }
            if (dx >= radius || dy >= radius) {
              return false;
            }
            return (radius - dx) ** 2 + (radius - dy) ** 2 > radius ** 2;
          })
        )
        .map((line) => ({
          pill: (element.textContent ?? "").slice(0, 24),
          line: [line.left, line.top, line.right, line.bottom].map(Math.round),
          box: [box.left, box.top, box.right, box.bottom].map(Math.round),
          radius: Math.round(radius)
        }));
    })
  );
  expect(outside).toEqual([]);

  await page.screenshot({
    path: test.info().outputPath("score.png"),
    fullPage: true
  });
});
