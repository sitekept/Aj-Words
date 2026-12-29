import { expect, test, type Page } from "@playwright/test";
import { createListWithTerms, frenchTitleOf, gotoHome, startMode, type WordPair } from "./helpers";

// Course cards carry inline markup in their fields (lib/rich-text.ts): `$…$`
// is maths rendered by KaTeX, `` `…` `` is code. A question whose answer is
// marked up is always multiple choice (lib/quiz-options.ts
// `answerRequiresChoice`): nobody types LaTeX. The other direction, graded on
// the plain word, stays writable.

// The Quizlet paste (`word\ttranslation`) carries `$` and backticks through
// untouched.
const FORMULAS: WordPair[] = [
  { word: "Coût marginal", translation: "$MC(X) = TC(X) - TC(X-1)$" },
  { word: "Coût moyen", translation: "$AC(X) = \\frac{TC(X)}{X}$" },
  { word: "Profit", translation: "$\\pi = RT - CT$" },
  { word: "Recette marginale", translation: "$Rm = \\Delta RT / \\Delta Q$" }
];

const FUNCTIONS: WordPair[] = [
  { word: "Compter les cellules non vides", translation: "`NBVAL(plage)`" },
  { word: "Additionner sous condition", translation: "`SOMME.SI(plage; critère)`" },
  { word: "Moyenne", translation: "`MOYENNE(plage)`" },
  { word: "Valeur maximale", translation: "`MAX(plage)`" }
];

/** Collects every console message or page error that mentions the CSP. */
const watchCsp = (page: Page) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    if (/Content Security Policy/i.test(error.message)) {
      violations.push(error.message);
    }
  });
  return violations;
};

const writtenInput = (page: Page) => page.getByLabel("Réponse", { exact: true });
const options = (page: Page) => page.locator(".question-card .choice-option");

/**
 * Answers every question of the run (the first option each time) until the
 * score screen, asserting on each that it is a choice question whose four
 * options are all rendered maths. Missed cards come back as retries, so the
 * run has no fixed length.
 */
const answerAllAsFormulaChoices = async (page: Page) => {
  for (let question = 0; question < 20; question += 1) {
    await expect(options(page)).toHaveCount(4);
    await expect(options(page).locator(".rich-math .katex")).toHaveCount(4);
    await expect(writtenInput(page)).toHaveCount(0);

    await options(page).first().click();
    await page.getByRole("button", { name: "Valider" }).click();
    const feedback = page.locator(".answer-feedback");
    await expect(feedback).toBeVisible();
    // A choice question: never « J'avais raison » (written answers only).
    await expect(page.getByRole("button", { name: "J'avais raison" })).toHaveCount(0);
    if (!(await feedback.evaluate((node) => node.classList.contains("correct")))) {
      // « Réponse : » shows the expected formula rendered, not its TeX.
      await expect(feedback.locator(".katex")).toBeVisible();
    }

    const next = page.getByRole("button", { name: /^(Suivant|Terminer)$/ });
    const label = (await next.innerText()).trim();
    await next.click();
    if (label === "Terminer") {
      return;
    }
    await expect(feedback).toBeHidden();
  }
  throw new Error("The run never reached its score screen.");
};

test("formulas render with KaTeX in the list rows and on the flashcards", async ({
  page
}) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  await createListWithTerms(page, "E2E Formules", FORMULAS);

  // List rows: rendered maths, no raw TeX delimiters.
  const rows = page.locator(".word-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.locator(".rich-math .katex")).toHaveCount(4);
  await expect(page.locator(".word-list")).not.toContainText("$MC(X)");

  // Flashcards: the word on the front, the formula on the back.
  await startMode(page, "Cartes mémo");
  await expect(page.locator(".flashcard-front")).not.toContainText("$");
  await page.getByRole("button", { name: "Retourner" }).click();
  await expect(page.locator(".flashcard-back .rich-math .katex")).toBeVisible();

  expect(csp).toEqual([]);
});

test("a choice quiz in the word → formula direction offers rendered formulas", async ({
  page
}) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  await createListWithTerms(page, "E2E Formules QCM", FORMULAS);

  await startMode(page, "Choix multiple");
  await expect(page.getByText("Choisis la formule")).toBeVisible();
  await answerAllAsFormulaChoices(page);

  // The score screen renders the formulas too.
  await expect(page.locator(".result-list .rich-math .katex").first()).toBeVisible();
  expect(csp).toEqual([]);
});

test("« Quiz écrit » asks a formula answer as multiple choice, the plain word stays typed", async ({
  page
}) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  await createListWithTerms(page, "E2E Formules écrit", FORMULAS);

  // Not hidden: the reverse direction is writable.
  await startMode(page, "Quiz écrit");
  await expect(page.getByText("Choisis la formule")).toBeVisible();
  await answerAllAsFormulaChoices(page);

  // Reverse: the formula is the prompt, the plain word is typed.
  await page.getByRole("button", { name: "Retour à la liste" }).click();
  const reverseToggle = page.getByRole("button", { name: "Traduction → Mot" });
  await reverseToggle.click();
  await expect(reverseToggle).toHaveAttribute("aria-pressed", "true");
  await startMode(page, "Quiz écrit");
  await expect(page.getByText("Tape le mot")).toBeVisible();
  await expect(page.locator(".question-card h2 .rich-math .katex")).toBeVisible();
  await expect(writtenInput(page)).toBeVisible();
  await expect(page.locator(".choice-grid")).toHaveCount(0);

  expect(csp).toEqual([]);
});

test("code renders in a monospace chip and is asked as multiple choice", async ({
  page
}) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  await createListWithTerms(page, "E2E Fonctions", FUNCTIONS);

  const code = page.locator(".word-row code.rich-code");
  await expect(code).toHaveCount(4);
  await expect(code.filter({ hasText: "NBVAL(plage)" })).toBeVisible();
  // The delimiters are markup, not text.
  await expect(page.locator(".word-list")).not.toContainText("`");

  await startMode(page, "Quiz écrit");
  await expect(options(page)).toHaveCount(4);
  await expect(options(page).locator("code.rich-code")).toHaveCount(4);
  await expect(writtenInput(page)).toHaveCount(0);

  expect(csp).toEqual([]);
});

test("a distribution's shape is drawn, and asked among shapes", async ({
  page
}) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  // A bundled course list: the Hebrew term is the word, the shape its answer.
  await page.goto("/?list=perso-stats-formes");
  await expect(
    page.getByRole("heading", { level: 1, name: "Stats — Formes de distribution" })
  ).toBeVisible();

  const drawings = page.locator(".word-row svg.rich-figure");
  // Six shapes, and three « ordre des mesures » notes with Mo / Md / X̄.
  await expect(drawings).toHaveCount(9);
  await expect(
    page.getByRole("img", { name: "Courbe en cloche, symétrique" })
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Queue à droite : le mode, puis la médiane, puis la moyenne" })
  ).toBeVisible();
  // The token is markup, not text.
  await expect(page.locator(".word-list")).not.toContainText("[[fig:");

  // The list's shape questions carry their own traps, all of them shapes.
  await startMode(page, "Choix multiple");
  for (let question = 0; question < 30; question += 1) {
    await expect(options(page)).toHaveCount(4);
    if (await options(page).locator("svg.rich-figure").count()) break;
    await options(page).first().click();
    await page.getByRole("button", { name: "Valider" }).click();
    await page.getByRole("button", { name: "Suivant", exact: true }).click();
    await expect(page.locator(".answer-feedback")).toBeHidden();
  }
  await expect(options(page).locator("svg.rich-figure")).toHaveCount(4);

  expect(csp).toEqual([]);
});

test("on a learner's own list, a shape is asked as « Choisis la courbe »", async ({ page }) => {
  await gotoHome(page);
  await createListWithTerms(page, "Courbes E2E", [
    { word: "Forme A", translation: "[[fig:cloche]]" },
    { word: "Forme B", translation: "[[fig:uniforme]]" },
    { word: "Forme C", translation: "[[fig:bimodale-u]]" },
    { word: "Forme D", translation: "[[fig:asym-positive]]" }
  ]);
  await startMode(page, "Choix multiple");
  await expect(page.getByText("Choisis la courbe")).toBeVisible();
  // Shapes are offered among shapes.
  await expect(options(page).locator("svg.rich-figure")).toHaveCount(4);
});

test("an economics graph is drawn with its axes and labelled curves", async ({ page }) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  await page.goto("/?list=perso-micro-marche");
  await expect(
    page.getByRole("heading", { level: 1, name: frenchTitleOf("perso-micro-marche") })
  ).toBeVisible();

  const equilibrium = page.locator(".word-row svg.rich-figure-plot").first();
  await expect(equilibrium).toBeVisible();
  await expect(equilibrium.locator(".rich-figure-series")).toHaveCount(2);
  for (const label of ["D", "S", "E"]) {
    await expect(equilibrium.getByText(label, { exact: true })).toHaveCount(1);
  }
  // The Hebrew term is the question. Shown with its vowels (lib/niqqud.ts):
  // the letters are what is checked.
  await expect
    .poll(async () => (await page.locator(".word-list").innerText()).replace(/[\u0591-\u05BD\u05BF\u05C1\u05C2]/g, ""))
    .toContain("שיווי משקל תחרותי");
  await expect(page.locator(".word-list")).not.toContainText("[[fig:");
  expect(csp).toEqual([]);
});

test("an accounting list asks journal entries and T-accounts with hand-written traps", async ({
  page
}) => {
  const csp = watchCsp(page);
  await gotoHome(page);
  await page.goto("/?list=perso-compta-comptes-t");
  await expect(
    page.getByRole("heading", { level: 1, name: "Compta — Comptes en T" })
  ).toBeVisible();
  // Each exercise's answer is a drawn T-account, never the raw token.
  await expect(page.locator(".word-row svg.rich-taccount")).toHaveCount(19);
  await expect(page.locator(".word-list")).not.toContainText("[[T:");
  await expect(
    page.getByRole("img", { name: /^Compte en T מזומנים — חובה : 200,000 \(1\), 20,000 \(7\)/ })
  ).toBeVisible();

  // Every question is a choice between four T-accounts.
  await page.getByRole("button", { name: "Choix multiple", exact: true }).click();
  await expect(page.locator(".question-card .eyebrow")).toHaveText("Choisis le bon compte en T");
  await expect(options(page)).toHaveCount(4);
  for (let index = 0; index < 4; index += 1) {
    await expect(options(page).nth(index).locator("svg.rich-taccount")).toHaveCount(1);
  }

  // Journal entries: « Choisis la bonne écriture », four entries.
  await page.getByRole("button", { name: "Quitter l'exercice", exact: true }).click();
  await page.goto("/?list=perso-compta-journal");
  await page.getByRole("button", { name: "Choix multiple", exact: true }).click();
  await expect(page.locator(".question-card .eyebrow")).toHaveText("Choisis la bonne écriture");
  await expect(options(page)).toHaveCount(4);
  await expect(options(page).first()).toContainText("ח:");
  expect(csp).toEqual([]);
});
