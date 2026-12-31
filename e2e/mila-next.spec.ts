import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  EXAM_CHOICE_KEY,
  frenchCards,
  hebrewCards,
  quizPrompt,
  readPrompt,
  seedExamChoice,
  seedLocale,
  squash
} from "./helpers";

// The new features (lib/features.ts) as a student WITHOUT an account meets
// them: the session of the day, the exam plan and the coach's door. A pass of
// its own, E2E_NEXT=1 (playwright.config.ts). Signing in needs Google, so it is
// covered by lib/account/*.test.ts with a fake client, never here.
//
// In Hebrew, nothing is selected by a wording: ids, classes, storage, and the
// cards read from the bundle.

const FIRST_LIST = "amirnet-mots-01-v2";
const DAY_MS = 24 * 60 * 60 * 1000;

const daily = (page: Page) => page.locator('section[aria-labelledby="daily-title"]');
const plan = (page: Page) => page.locator('section[aria-labelledby="plan-title"]');
const end = (page: Page) => page.locator('section[aria-labelledby="daily-end-title"]');
const card = (page: Page) => page.locator(".question-card");
const feedback = (page: Page) => page.locator(".answer-feedback");
const count = (page: Page) => page.locator(".study-count");
const accountButton = (page: Page) => page.locator("#account-button");

/** Requests to anywhere but the app itself: stopped, and kept to be told. */
let outside: string[] = [];

test.beforeEach(async ({ page }) => {
  outside = [];
  await page.route(
    (url) => url.hostname !== "localhost",
    (route) => {
      outside.push(route.request().url());
      return route.abort();
    }
  );
});

/** « Accepter » already pressed, unless the test is about it. */
const seedAgreement = (page: Page) =>
  page.addInitScript(() => {
    if (!window.localStorage.getItem("mila.agreement")) {
      window.localStorage.setItem(
        "mila.agreement",
        JSON.stringify({ version: 1, accepted: true, owner: null })
      );
    }
  });
const agreementDialog = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.locator(".agreement-points") });

const openHome = async (page: Page, exam = "amirnet") => {
  await seedExamChoice(page, exam);
  await seedAgreement(page);
  await page.goto("/");
  await expect(daily(page)).toBeVisible();
};

const startSession = async (page: Page) => {
  await daily(page).getByRole("button").first().click();
  await expect(card(page)).toBeVisible();
};

/** The cards of the first session of a new AMIRNET student, both languages. */
const ANSWERS = new Map(
  [...frenchCards(FIRST_LIST), ...hebrewCards(FIRST_LIST)].map(
    ({ id, word, translation }) => [`${word}|${squash(translation)}`, { id, word, translation }]
  )
);

/** Answers the question on screen, right or wrong, and leaves the verdict up. */
const answer = async (page: Page, right = true) => {
  const prompt = await readPrompt(page);
  const good = [...ANSWERS.values()]
    .filter(({ word }) => word === prompt)
    .map(({ translation }) => squash(translation));
  const options = page.locator(".choice-option");
  if (await options.count()) {
    const texts = (await options.allInnerTexts()).map(squash);
    const index = texts.findIndex((text) => good.includes(text) === right);
    expect(index, `no ${right ? "right" : "wrong"} option for « ${prompt} »`).toBeGreaterThan(-1);
    await options.nth(index).click();
  } else {
    const locale = await page.locator("html").getAttribute("lang");
    const text = good[locale === "he" ? good.length - 1 : 0];
    await card(page).locator("input, textarea").first().fill(right ? text : "zzz");
  }
  await page.locator('button[type="submit"]').click();
  await expect(feedback(page)).toBeVisible();
};

/** « Suivant » / « Terminer »: the one main button under a verdict. */
const goOn = async (page: Page) => {
  await page.locator(".question-card .button-primary").last().click();
  await expect(feedback(page)).toHaveCount(0);
};

const playToTheEnd = async (page: Page, left: number) => {
  for (let played = 0; played < left; played += 1) {
    await answer(page);
    await goOn(page);
  }
  await expect(end(page)).toBeVisible();
};

/** Attempts stored, by list. */
const storedAttempts = (page: Page) =>
  page.evaluate(() => {
    const lists = JSON.parse(window.localStorage.getItem("worddeck.v1.lists") ?? "[]") as Array<{
      id: string;
      items: Array<{ attempts?: number }>;
    }>;
    return Object.fromEntries(
      lists
        .map((list) => [
          list.id,
          list.items.reduce((sum, item) => sum + (item.attempts ?? 0), 0)
        ])
        .filter(([, attempts]) => attempts)
    );
  });

const expectNoOverflow = async (page: Page) => {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(extra).toBeLessThanOrEqual(0);
};

/** Chooses the exam's date in Mila's own calendar, a day in `days`. */
const pickDay = async (form: Locator, days: number) => {
  await form.locator('[data-field="date"]').click();
  const day = form.locator(`[data-day="${inDays(days)}"]`);
  // The next month at the most: the head's second button.
  if (!(await day.count())) {
    await form.locator('[role="group"] .icon-button').last().click();
  }
  await day.click();
  await expect(form.locator('[data-field="date"]')).toHaveAttribute("data-value", inDays(days));
  await expect(form.locator("[data-day]")).toHaveCount(0);
};

const inDays = (days: number) => {
  const date = new Date(Date.now() + days * DAY_MS);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

test.describe("in French", () => {
  test("home: one main action, the sign-in in sight, nothing leaves the device", async ({
    page
  }) => {
    await openHome(page);
    await expect(daily(page).getByRole("button", { name: "Commencer" })).toBeVisible();
    await expect(page.locator(".library-greeting")).toHaveCount(0);
    await expect(page.locator(".button-primary:visible")).toHaveCount(1);
    await expect(accountButton(page)).toBeInViewport();
    await expect(accountButton(page)).toHaveText("Se connecter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectNoOverflow(page);
    expect(outside).toEqual([]);
  });

  test("a whole session: recorded on the cards' own list, then the day is done", async ({
    page
  }) => {
    await openHome(page);
    await startSession(page);
    // An exercise like any other: the logo alone, no way to sign in by mistake.
    await expect(page.locator(".exercise-topbar")).toBeVisible();
    await expect(accountButton(page)).toHaveCount(0);
    await expect(count(page)).toHaveText("1 / 10");
    await playToTheEnd(page, 10);

    await expect(end(page).getByRole("heading", { level: 1 })).toHaveText(
      "C’est fait pour aujourd’hui"
    );
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 10 });
    await expectNoOverflow(page);

    await end(page).getByRole("button", { name: "Terminer" }).click();
    await expect(daily(page)).toContainText("C’est fait pour aujourd’hui");
    await page.reload();
    await expect(daily(page)).toContainText("C’est fait pour aujourd’hui");

    await daily(page).getByRole("button", { name: "Encore 10" }).click();
    await expect(count(page)).toHaveText("1 / 10");
    expect(outside).toEqual([]);
  });

  test("without a network: the session ends, counted once however often it is pressed, and the plan opens", async ({
    page,
    context
  }) => {
    await openHome(page);
    await startSession(page);
    await context.setOffline(true);
    for (let played = 0; played < 9; played += 1) {
      await answer(page);
      await goOn(page);
    }
    await answer(page);
    await page
      .locator(".question-card .button-primary")
      .last()
      .evaluate((button: HTMLElement) => {
        button.click();
        button.click();
      });
    await expect(end(page)).toBeVisible();
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 10 });
    await end(page).getByRole("button", { name: "Terminer" }).click();
    await plan(page).getByRole("button", { name: "Créer mon plan" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("the same session in two tabs: each card counts once", async ({ page, context }) => {
    await openHome(page);
    await startSession(page);
    await answer(page);
    await goOn(page);
    const other = await context.newPage();
    await openHome(other);
    await startSession(other);
    await expect(count(other)).toHaveText("2 / 10");
    // This tab goes on without coming back to the front, then the other ends.
    await answer(page);
    await goOn(page);
    await playToTheEnd(other, 9);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(daily(page)).toContainText("C’est fait pour aujourd’hui");
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 10 });
  });

  test("« Encore 10 » from the end screen is a new series", async ({ page }) => {
    await openHome(page);
    await startSession(page);
    await playToTheEnd(page, 10);
    await end(page).getByRole("button", { name: "Encore 10" }).click();
    await expect(count(page)).toHaveText("1 / 10");
    await expect(feedback(page)).toHaveCount(0);
  });

  test("a reload in the middle: the session is taken up where it was", async ({ page }) => {
    await openHome(page);
    await startSession(page);
    await answer(page);
    await goOn(page);
    await answer(page);
    await goOn(page);
    const prompt = await readPrompt(page);

    await page.reload();
    await expect(daily(page)).toContainText("Encore 8 cartes");
    await daily(page).getByRole("button", { name: "Reprendre" }).click();
    await expect(count(page)).toHaveText("3 / 10");
    expect(await readPrompt(page)).toBe(prompt);
    await playToTheEnd(page, 8);
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 10 });
  });

  test("a link to a list wins over the session, which waits", async ({ page }) => {
    await openHome(page);
    await startSession(page);
    await answer(page);
    await goOn(page);
    await page.goto("/?list=amirnet-mots-02-v2");
    await expect(page.locator(".mode-grid")).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await page.locator(".brand-button").click();
    await page.locator(".exam-picker").getByRole("button", { name: "Annuler" }).click();
    await expect(daily(page).getByRole("button", { name: "Reprendre" })).toBeVisible();
  });

  test("a change of language keeps the answers, one still on its verdict included", async ({
    page
  }) => {
    await openHome(page);
    await startSession(page);
    await answer(page);
    await goOn(page);
    await answer(page);
    await page.locator(".study-exit").click();
    await page.locator(".language-toggle:visible, .language-button:visible").first().click();
    await page.locator('button.language-choice[lang="he"]').click();
    await page.getByRole("dialog").locator(".button-primary").click();

    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(daily(page)).toContainText("8");
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 2 });
    await startSession(page);
    await expect(count(page)).toHaveText("1 / 8");
    await playToTheEnd(page, 8);
    // Each card answered once, in one language or the other.
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 10 });
  });

  test("a plan is made for another exam, and its practice exam opens", async ({ page }) => {
    await openHome(page);
    await plan(page).getByRole("button", { name: "Créer mon plan" }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Matière").selectOption("yael");
    await pickDay(form, 3);
    await form.getByRole("button", { name: "Créer mon plan" }).click();
    await expect(form).toHaveCount(0);

    await expect(plan(page)).toContainText("Examen dans 3 jours");
    await expect(daily(page)).toContainText("YAEL");
    await expect(page.locator(".button-primary:visible")).toHaveCount(1);
    await expectNoOverflow(page);
    await page.reload();
    await expect(plan(page)).toContainText("Examen dans 3 jours");

    // The library shows AMIRNET: the exam comes from the plan all the same.
    await plan(page).getByRole("button", { name: "Faire l’examen blanc" }).click();
    await expect(page.getByRole("dialog")).toContainText("YAEL");
    await page.getByRole("dialog").getByRole("button", { name: "Commencer l’examen" }).click();
    await expect(count(page)).toHaveText("1 / 22");
    expect(await page.evaluate((key) => window.localStorage.getItem(key), EXAM_CHOICE_KEY)).toBe(
      "amirnet"
    );
  });

  test("the coach without an account: the door, never a loss of the exercise", async ({
    page
  }) => {
    await openHome(page, "perso");
    // Several courses and no history: the student says which.
    await daily(page).getByRole("button", { name: "Micro-économie" }).click();
    await expect(card(page)).toBeVisible();
    const why = page.getByRole("button", { name: "Demander au coach" });
    // Not every wrong answer has something to explain: the first that has.
    await expect(async () => {
      if (await feedback(page).count()) {
        await goOn(page);
      }
      await readPrompt(page);
      await page.locator(".choice-option").last().click();
      await page.locator('button[type="submit"]').click();
      await expect(feedback(page)).toBeVisible();
      await expect(why).toBeVisible({ timeout: 300 });
    }).toPass({ timeout: 45_000 });

    const prompt = await quizPrompt(page).innerText();
    expect(outside).toEqual([]);
    await why.click();
    await expect(card(page)).toContainText("Connecte-toi pour avoir une explication.");
    await card(page).getByRole("button", { name: "Se connecter" }).click();
    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("button", { name: "Continuer avec Google" })).toBeVisible();
    await panel.getByRole("button", { name: "Fermer" }).click();
    await expect(panel).toHaveCount(0);
    expect(await quizPrompt(page).innerText()).toBe(prompt);
    await expect(feedback(page)).toBeVisible();
  });

  test("the logo and « Changer d’examen » lead to the choice of the exam", async ({ page }) => {
    await openHome(page);
    const change = page.locator(".topbar-exam");
    await expect(change).toHaveText("Changer d’examen");
    await expect(change).toBeInViewport();
    for (const button of [page.locator(".brand-button"), change]) {
      await button.click();
      await expect(page.locator(".exam-picker")).toBeVisible();
      await expect(change).toHaveCount(0);
      await expect(accountButton(page)).toBeInViewport();
      await expectNoOverflow(page);
      await page.locator(".exam-picker").getByRole("button", { name: "Annuler" }).click();
      await expect(daily(page)).toBeVisible();
    }
  });

  test("« Se connecter » goes straight to Google, and says so when it cannot", async ({ page }) => {
    await openHome(page);
    expect(outside).toEqual([]);
    await accountButton(page).click();
    // Google is out of reach here: the reason, and the same press again.
    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("status").first()).not.toBeEmpty({ timeout: 20_000 });
    await expect(panel.getByRole("button", { name: "Continuer avec Google" })).toBeVisible();
    expect(outside.length).toBeGreaterThan(0);
  });

  test("the first visit asks once: refused, everything but the account and the coach", async ({
    page
  }) => {
    await seedExamChoice(page);
    await page.goto("/");
    const asked = agreementDialog(page);
    await expect(asked).toBeVisible();
    await expect(asked.locator('a[href="/conditions"]')).toBeVisible();
    await expectNoOverflow(page);
    await asked.getByRole("button", { name: "Refuser" }).click();
    await expect(asked).toHaveCount(0);

    await page.reload();
    await expect(daily(page)).toBeVisible();
    await expect(asked).toHaveCount(0);
    await startSession(page);
    await page.locator(".study-exit").click();
    await expect(asked).toHaveCount(0);
    // The account needs it: asked by the press, and nothing left before.
    await accountButton(page).click();
    await expect(asked).toBeVisible();
    expect(outside).toEqual([]);
    await asked.getByRole("button", { name: "Accepter" }).click();
    await expect(asked).toHaveCount(0);
    await expect(page.getByRole("dialog")).toContainText("Garde ta progression partout");
    await page.reload();
    await expect(daily(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the terms: linked from the home, in this language", async ({ page }) => {
    await openHome(page);
    await expect(page.locator('.app-footer a[href="/conditions"]').first()).toBeAttached();
    // The first screen: what an account is for, Google at one press.
    await page.locator(".brand-button").click();
    await expect(page.locator(".exam-picker").getByRole("button", { name: "Continuer avec Google" })).toBeVisible();
    expect(outside).toEqual([]);
    await page.goto("/conditions");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Conditions et confidentialité");
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(outside).toEqual([]);
  });

  test("a wrong word shows what it means, without an account or the network", async ({ page }) => {
    await openHome(page);
    await startSession(page);
    await answer(page, false);
    // The answer is another card's: its own word stands next to it.
    if (await page.locator(".choice-option").count()) {
      await expect(card(page)).toContainText("Ta réponse, c'est");
    }
    expect(outside).toEqual([]);
  });

  test("no coach in an exam: neither blind nor against the clock", async ({ page }) => {
    await openHome(page);
    await page.locator(".mock-grid button").first().click();
    await page.getByRole("dialog").locator(".button-primary").click();
    await page.locator(".choice-option").first().click();
    await page.locator('button[type="submit"]').click();
    await expect(count(page)).toHaveText("2 / 18");
    await expect(page.getByRole("button", { name: "Demander au coach" })).toHaveCount(0);
    await page.locator(".study-exit").click();

    await page.goto(`/?list=${FIRST_LIST}`);
    await page.getByRole("button", { name: "Chrono examen", exact: true }).click();
    await answer(page, false);
    await expect(page.getByRole("button", { name: "Demander au coach" })).toHaveCount(0);
    await expect(card(page)).not.toContainText("Ta réponse, c'est");
  });
});

test.describe("in Hebrew", () => {
  // The default storage holds the French choice (playwright.config.ts).
  test.use({ storageState: { cookies: [], origins: [] } });
  test.beforeEach(({ page }) => seedLocale(page, "he"));

  test("a whole session, right to left", async ({ page }) => {
    await openHome(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator(".button-primary:visible")).toHaveCount(1);
    await expect(accountButton(page)).toBeInViewport();
    await expectNoOverflow(page);

    await startSession(page);
    await expect(count(page)).toHaveText("1 / 10");
    await playToTheEnd(page, 10);
    await expectNoOverflow(page);
    expect(await storedAttempts(page)).toEqual({ [FIRST_LIST]: 10 });

    await end(page).locator(".button-primary").click();
    await expect(daily(page).locator(".button-primary")).toHaveCount(0);
    expect(outside).toEqual([]);
  });

  test("a plan offers only what this language shows", async ({ page }) => {
    await openHome(page);
    await plan(page).getByRole("button").first().click();
    const form = page.getByRole("dialog");
    await expect(form.locator('option[value="amirnet"]')).toHaveCount(1);
    await expect(form.locator('option[value="yael"]')).toHaveCount(0);
    await form.locator("select").first().selectOption("amirnet");
    await pickDay(form, 3);
    await form.locator(".button-primary").last().click();
    await expect(form).toHaveCount(0);
    await expect(plan(page).locator("#plan-title")).toContainText("3");
    await expectNoOverflow(page);
  });
});

test("the very first screen signs in too, in either language", async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem("e2e.first")) {
      window.sessionStorage.setItem("e2e.first", "1");
      window.localStorage.clear();
    }
  });
  await page.goto("/");
  const picker = page.locator(".language-picker");
  await expect(picker.locator(".language-sign-in")).toHaveCount(2);
  await expectNoOverflow(page);
  await page.waitForTimeout(2_000);
  expect(outside).toEqual([]);
  await picker.locator('.language-sign-in[lang="he"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator(".exam-picker")).toBeVisible();
  // The one agreement first, then Google from its own press: until then the
  // press on « Se connecter » has reached nobody.
  await expect(agreementDialog(page)).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(outside).toEqual([]);
  await agreementDialog(page).locator(".button-primary").click();
  await expect(agreementDialog(page)).toHaveCount(0);
  await expect(page.getByRole("dialog").locator("svg[viewBox='0 0 48 48']")).toBeVisible();
  await expect.poll(() => outside.length).toBeGreaterThan(0);
});
