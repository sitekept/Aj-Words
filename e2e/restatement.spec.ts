import { expect, test, type Locator, type Page } from "@playwright/test";
import { readPrompt, startMode } from "./helpers";

// Restatement questions and hand-written ("authored") options. Neither can be
// entered through the list form, and the bundle has no restatement list yet,
// so the lists are seeded straight into storage before load, in the shape
// loadLists reads back (local lists are stored whole).
//
// A restatement card: `translation` = the original sentence (the prompt),
// `word` = the restatement that keeps its meaning, `distractors` = three that
// do not. Question order is random: every check looks the displayed prompt up
// instead of assuming an order.

interface SeedCard {
  word: string;
  translation: string;
  note?: string;
  distractors?: string[];
}

const RESTATEMENTS: SeedCard[] = [
  {
    translation: "Despite the heavy rain, the match went ahead as planned.",
    word: "The match took place even though it was raining heavily.",
    note: "« Despite » = malgré : la pluie n'a pas empêché le match.",
    distractors: [
      "The match was cancelled because of the heavy rain.",
      "The heavy rain started as soon as the match ended.",
      "The match was planned for a day without rain."
    ]
  },
  {
    translation: "Few people expected the small company to survive the crisis.",
    word: "Most people thought the small company would not survive the crisis.",
    distractors: [
      "Many people helped the small company during the crisis.",
      "The crisis was expected by only a few people in the company.",
      "The small company caused the crisis that few people expected."
    ]
  },
  {
    translation: "The museum is closed to visitors until the renovation is complete.",
    word: "Visitors cannot enter the museum before the renovation is finished.",
    distractors: [
      "Visitors are asked to help complete the renovation of the museum.",
      "The museum closed after the renovation was complete.",
      "The renovation of the museum depends on the number of visitors."
    ]
  },
  {
    translation: "Had she left earlier, she would have caught the train.",
    word: "She missed the train because she did not leave early enough.",
    distractors: [
      "She caught the train because she left earlier than usual.",
      "She left early, but the train had already gone.",
      "She would rather take the train than leave early."
    ]
  }
];

const PLAIN: SeedCard[] = [
  { word: "to assess", translation: "évaluer" },
  { word: "to enhance", translation: "améliorer" },
  { word: "to imply", translation: "sous-entendre" },
  { word: "to yield", translation: "produire" }
];

const AUTHORED_CLOZE: SeedCard = {
  word: "although",
  translation: "____ it was late, they kept working.",
  note: "bien que",
  distractors: ["because", "unless", "therefore"]
};

const BLANK = "______";
const displayed = (card: SeedCard) => card.translation.replace(/_{2,}/g, BLANK);

// About 200 characters each, plus a note: the longest a real item gets.
const LONG_CARD: SeedCard = {
  translation:
    "Although the committee had repeatedly promised to publish its findings before the end of the year, the report was delayed several times and only appeared after most of the original members had resigned.",
  word:
    "The committee's report came out much later than it had promised, by which time most of the people who had originally sat on the committee when the work began were no longer members of it at all.",
  note:
    "« Although … had promised » : la promesse n'a pas été tenue ; « only appeared after » : le rapport est sorti en retard, après le départ de la plupart des membres.",
  distractors: [
    "The committee published its findings before the end of the year, as its members had repeatedly promised they would do.",
    "Most of the original members resigned because the committee refused to publish its findings before the end of the year.",
    "The report was delayed several times because the committee kept changing its members before the end of the year."
  ]
};

const RESTATE_LIST = { id: "e2e-restatement", title: "E2E Reformulation" };
const LONG_LIST = { id: "e2e-restatement-long", title: "E2E Reformulation longue" };
const MIXED_LIST = { id: "e2e-authored-mixed", title: "E2E Options écrites" };
const FLASH_LIST = { id: "e2e-restatement-flash", title: "E2E Reformulation cartes" };

const seedItem = (id: string, card: SeedCard) => ({ id, ...card });

const SEEDED_LISTS = [
  {
    ...RESTATE_LIST,
    language: "Anglais / Français",
    exam: "amirnet",
    section: "restatement",
    items: RESTATEMENTS.map((card, index) => seedItem(`r-${index}`, card)),
    testHistory: []
  },
  {
    ...MIXED_LIST,
    language: "Anglais / Français",
    items: [
      ...PLAIN.map((card, index) => seedItem(`p-${index}`, card)),
      seedItem("c-0", AUTHORED_CLOZE),
      seedItem("r-0", RESTATEMENTS[0])
    ],
    testHistory: []
  },
  {
    ...LONG_LIST,
    language: "Anglais / Français",
    section: "restatement",
    items: [seedItem("rl-0", LONG_CARD)],
    testHistory: []
  },
  {
    ...FLASH_LIST,
    language: "Anglais / Français",
    section: "restatement",
    items: [seedItem("rf-0", RESTATEMENTS[0])],
    testHistory: []
  }
];

/** Displayed prompt → the card it belongs to. */
const CARD_BY_PROMPT = new Map<string, SeedCard>([
  ...RESTATEMENTS.map((card) => [card.translation, card] as const),
  ...PLAIN.map((card) => [card.word, card] as const),
  [displayed(AUTHORED_CLOZE), AUTHORED_CLOZE] as const
]);

const isRestatement = (card: SeedCard) => RESTATEMENTS.includes(card);

/**
 * The answer graded for this card in the forward direction: `word` for
 * gap-fill and authored-option cards, the translation otherwise.
 */
const answerFor = (card: SeedCard) =>
  card.distractors?.length || card.translation.includes("____")
    ? card.word
    : card.translation;

test.beforeEach(async ({ page }) => {
  // Init scripts run again on every reload: seed only once. The exam choice
  // is pinned so an exam-choice screen, if any, never stands in the way.
  await page.addInitScript((lists) => {
    if (!window.localStorage.getItem("worddeck.v1.lists")) {
      window.localStorage.setItem("worddeck.v1.lists", JSON.stringify(lists));
    }
    window.localStorage.setItem("ajwords.v1.exam", "amirnet");
  }, SEEDED_LISTS);
});

// By URL (?list=), not through the library: the home screen is being rebuilt
// and, below 760px, an open list hides the library anyway.
const openList = async (page: Page, list: { id: string; title: string }) => {
  await page.goto(`/?list=${list.id}`);
  await expect(page.getByRole("heading", { level: 1, name: list.title })).toBeVisible();
};

const choiceOptions = (page: Page) => page.locator(".choice-grid").getByRole("radio");
const writtenInput = (page: Page) => page.getByLabel("Réponse", { exact: true });
const feedbackPanel = (page: Page) => page.locator(".answer-feedback");

const optionTexts = async (page: Page) =>
  (await choiceOptions(page).allInnerTexts()).map((text) => text.trim()).sort();

const expectAuthoredOptions = async (page: Page, card: SeedCard) => {
  await expect(choiceOptions(page)).toHaveCount(4);
  expect(await optionTexts(page)).toEqual([card.word, ...(card.distractors ?? [])].sort());
  await expect(writtenInput(page)).toHaveCount(0);
};

const pickOption = async (page: Page, option: string) => {
  await page.locator(".choice-grid").getByRole("radio", { name: option, exact: true }).click();
  await page.getByRole("button", { name: "Valider" }).click();
};

/** "Suivant", or "Terminer" on the last question; waits for the next prompt. */
const advance = async (page: Page) => {
  const finish = page.getByRole("button", { name: "Terminer" });
  if (await finish.isVisible()) {
    await finish.click();
    return false;
  }
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(feedbackPanel(page)).toBeHidden();
  return true;
};

test("a restatement list offers no written quiz and no direction toggle", async ({ page }) => {
  await openList(page, RESTATE_LIST);

  await expect(page.getByRole("button", { name: "Quiz écrit", exact: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Sens des questions" })).toHaveCount(0);
  for (const mode of ["Choix multiple", "Test mixte", "Révision complète", "Chrono examen"]) {
    await expect(page.getByRole("button", { name: mode, exact: true })).toBeEnabled();
  }

  // A list without a section keeps the written quiz.
  await openList(page, MIXED_LIST);
  await expect(page.getByRole("button", { name: "Quiz écrit", exact: true })).toBeVisible();
});

test("restatement questions are always choice among the four authored sentences, retries too", async ({
  page
}) => {
  await openList(page, RESTATE_LIST);
  // « Test mixte » would type every other question: a restatement never is.
  await startMode(page, "Test mixte");
  await expect(page.locator(".study-count")).toHaveText(`1 / ${RESTATEMENTS.length}`);

  let missed: SeedCard | null = null;
  let sawRetry = false;
  let more = true;
  while (more) {
    const prompt = await readPrompt(page);
    const card = CARD_BY_PROMPT.get(prompt);
    expect(card && isRestatement(card), `restatement card for "${prompt}"`).toBe(true);

    await expect(page.locator(".question-card .eyebrow")).toHaveText(
      "Choisissez la phrase de même sens"
    );
    await expectAuthoredOptions(page, card!);

    const isRetry = await page.locator(".quiz-retry-badge").isVisible();
    if (isRetry) {
      expect(card).toBe(missed);
      sawRetry = true;
    }

    if (!missed && !isRetry) {
      // Miss the first one on purpose: it comes back later in the session.
      missed = card!;
      await pickOption(page, card!.distractors![0]);
      await expect(feedbackPanel(page)).toContainText(`Réponse : ${card!.word}`);
      // Choice answers get no « J'avais raison ».
      await expect(page.getByRole("button", { name: "J'avais raison" })).toHaveCount(0);
    } else {
      await pickOption(page, card!.word);
      await expect(feedbackPanel(page)).toContainText("Correct");
    }
    more = await advance(page);
  }

  expect(sawRetry).toBe(true);
});

test("a restatement card stays choice even in « Quiz écrit »", async ({ page }) => {
  await openList(page, MIXED_LIST);
  await startMode(page, "Quiz écrit");

  const total = PLAIN.length + 2;
  await expect(page.locator(".study-count")).toHaveText(`1 / ${total}`);

  let sawRestatement = false;
  for (let question = 0; question < total; question += 1) {
    const prompt = await readPrompt(page);
    const card = CARD_BY_PROMPT.get(prompt);
    expect(card, `card for "${prompt}"`).toBeDefined();

    if (isRestatement(card!)) {
      sawRestatement = true;
      await expectAuthoredOptions(page, card!);
      await pickOption(page, card!.word);
    } else {
      await expect(choiceOptions(page)).toHaveCount(0);
      await writtenInput(page).fill(answerFor(card!));
      await page.getByRole("button", { name: "Valider" }).click();
    }
    await expect(feedbackPanel(page)).toContainText("Correct");
    await advance(page);
  }

  expect(sawRestatement).toBe(true);
});

test("a completion card with authored distractors offers exactly its own options", async ({
  page
}) => {
  await openList(page, MIXED_LIST);
  await startMode(page, "Choix multiple");

  const total = PLAIN.length + 2;
  let sawCloze = false;
  for (let question = 0; question < total && !sawCloze; question += 1) {
    const prompt = await readPrompt(page);
    const card = CARD_BY_PROMPT.get(prompt);
    expect(card, `card for "${prompt}"`).toBeDefined();

    if (card === AUTHORED_CLOZE) {
      sawCloze = true;
      await expect(page.locator(".question-card .eyebrow")).toHaveText("Complétez la phrase");
      await expectAuthoredOptions(page, card);
    } else {
      await pickOption(page, answerFor(card!));
      await expect(feedbackPanel(page)).toContainText("Correct");
      await advance(page);
    }
  }

  expect(sawCloze).toBe(true);
});

test("an Amirnet restatement chrono runs at the official pace: 3 questions, 2 minutes each", async ({
  page
}) => {
  await openList(page, RESTATE_LIST);
  await startMode(page, "Chrono examen");

  await expect(page.locator(".study-count")).toHaveText("1 / 3");
  const text = (await page.getByRole("timer").innerText()).trim();
  const match = /(\d{2}):(\d{2})/.exec(text);
  expect(match, `timer text "${text}"`).not.toBeNull();
  const seconds = Number(match![1]) * 60 + Number(match![2]);
  expect(seconds).toBeLessThanOrEqual(360);
  expect(seconds).toBeGreaterThanOrEqual(355);

  const card = CARD_BY_PROMPT.get(await readPrompt(page));
  expect(card && isRestatement(card)).toBe(true);
  await expectAuthoredOptions(page, card!);
});

/** Taps on touch projects, clicks elsewhere: both must flip the card. */
const press = async (locator: Locator, isMobile: boolean) => {
  if (isMobile) {
    await locator.tap();
  } else {
    await locator.click();
  }
};

test("a restatement flashcard shows the sentence first, then its restatement and note", async ({
  page,
  isMobile
}) => {
  await openList(page, FLASH_LIST);
  await startMode(page, "Cartes mémo");

  const card = RESTATEMENTS[0];
  const front = page.locator(".flashcard-front");
  const back = page.locator(".flashcard-back");
  await expect(front).toContainText("Phrase");
  await expect(front).toContainText(card.translation);
  await expect(front).not.toContainText(card.word);

  // Tapping (or clicking) the card itself flips it, and flips it back. The
  // card names its flip action after what the other face holds.
  const flashcard = page.locator(".flashcard");
  await expect(flashcard).toHaveAttribute("aria-pressed", "false");
  await expect(flashcard).toHaveAccessibleName("Afficher la réponse");
  await press(flashcard, isMobile);
  await expect(flashcard).toHaveAttribute("aria-pressed", "true");
  await expect(flashcard).toHaveClass(/is-flipped/);
  await expect(flashcard).toHaveAccessibleName("Afficher la phrase");

  await expect(back).toContainText("Même sens");
  await expect(back).toContainText(card.word);
  await expect(back).toContainText(card.note!);
  await expect(back).not.toContainText(card.translation);
  for (const distractor of card.distractors!) {
    await expect(flashcard).not.toContainText(distractor);
  }

  await press(flashcard, isMobile);
  await expect(flashcard).toHaveAttribute("aria-pressed", "false");
  await expect(flashcard).not.toHaveClass(/is-flipped/);
});

test("a flashcard drag shorter than the threshold neither flips nor assesses; a long one assesses", async ({
  page
}) => {
  await openList(page, FLASH_LIST);
  await startMode(page, "Cartes mémo");

  const flashcard = page.locator(".flashcard");
  const box = await flashcard.boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;

  // Short drag: snaps back, and its release is not taken for a tap.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 6 });
  await page.mouse.up();
  await expect(flashcard).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".flashcard-summary")).toHaveCount(0);

  // Past the threshold to the right: « Acquis », and the one-card deck ends.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 220, y, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".flashcard-summary-card.mastered strong")).toHaveText("1");
});

test("a long restatement card and its note stay inside the card on both faces", async ({
  page,
  isMobile
}) => {
  await openList(page, LONG_LIST);
  await startMode(page, "Cartes mémo");

  const flashcard = page.locator(".flashcard");
  await expect(page.locator(".flashcard-front")).toContainText(LONG_CARD.translation);
  await press(flashcard, isMobile);
  await expect(flashcard).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".flashcard-back")).toContainText(LONG_CARD.note!);

  // No face spills its content (above or below: a centred overflow goes both
  // ways), and each face fits in the card. offset* ignore the 3D transforms.
  const overflow = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>(".flashcard")!;
    return Array.from(document.querySelectorAll<HTMLElement>(".flashcard-side")).map(
      (face) => {
        const children = Array.from(face.children) as HTMLElement[];
        const top = Math.min(...children.map((child) => child.offsetTop));
        const bottom = Math.max(
          ...children.map((child) => child.offsetTop + child.offsetHeight)
        );
        // Inside the padding box: content eating into the padding runs under
        // the gradient bar at the top before it ever leaves the face.
        const style = getComputedStyle(face);
        const paddingTop = parseFloat(style.paddingTop);
        const paddingBottom = parseFloat(style.paddingBottom);
        return {
          spills:
            top < paddingTop - 1 ||
            bottom > face.clientHeight - paddingBottom + 1,
          taller: face.offsetHeight > card.offsetHeight + 1
        };
      }
    );
  });
  expect(overflow).toEqual([
    { spills: false, taller: false },
    { spills: false, taller: false }
  ]);
});
