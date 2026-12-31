import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  feedback,
  frenchCards,
  frenchTitleOf,
  hebrewCards,
  hebrewTitleOf,
  readPrompt,
  seedExamChoice,
  seedLocale,
  squash,
  type HebrewCard
} from "./helpers";

// The Hebrew version RUN: quizzes, flashcards, mock exams, the Chrono examen
// and their scores, in עברית (lib/i18n/he, the `he` blocks of the bundle).
// e2e/language*.spec.ts cover the language itself (the picker, which lists
// each language shows); this file proves what a Hebrew-speaking student
// depends on once the exercise is running.
//
// Hebrew pages are never driven by an interface wording: those texts are the
// translators' to improve. A control is found by the structure the components
// own (`.mode-grid > button` by position, `.quiz-actions button[type=submit]`,
// `#written-answer`, `[role=radio]`, `.answer-feedback`, `.study-count`,
// `.study-exit`, `.mock-card`…) and a card by its CONTENT, read from the
// bundle (`hebrewCards`, lib/builtin-vocabulary-data.json): the expected
// answer is never typed here. The few Hebrew strings of this file name a
// mock exam (« סימולציה 1 », lib/i18n/he/exams.ts `mock.numbered`).
//
// Starts from an EMPTY storage (like language.spec.ts): the default one holds
// the French choice, and every test here seeds Hebrew itself.
test.use({ storageState: { cookies: [], origins: [] } });

const AMIRNET_LIST = "amirnet-mots-01-v2";
const LISTS_KEY = "worddeck.v1.lists";
const SESSIONS_KEY = "ajwords.v1.quizSessions";

const HEBREW_LETTER = /[֐-׿]/;
const CORRECT = /(^|\s)correct(\s|$)/;
const WRONG = /(^|\s)wrong(\s|$)/;

// ---------------------------------------------------------------------------
// Page and storage
// ---------------------------------------------------------------------------

/** What `html` must look like on every screen of the Hebrew version. */
const expectHebrewDocument = async (page: Page) => {
  await expect(page.locator('html[lang="he"][dir="rtl"]')).toHaveCount(1);
};

/** Opens a bundled list, in Hebrew, with its exam already chosen. */
const openList = async (
  page: Page,
  listId: string,
  choice: "amirnet" | "perso" = "amirnet"
) => {
  await seedLocale(page, "he");
  await seedExamChoice(page, choice);
  await page.goto(`/?list=${listId}`);
  await expectHebrewDocument(page);
  await expect(page.locator("#detail-title")).toHaveText(hebrewTitleOf(listId));
};

/** The library of an exam, in Hebrew (the mock exams are at its top). */
const openLibrary = async (page: Page, choice: "amirnet" | "perso" = "amirnet") => {
  await seedLocale(page, "he");
  await seedExamChoice(page, choice);
  await page.goto("/");
  await expectHebrewDocument(page);
  await expect(page.locator(".list-card").first()).toBeVisible();
};

/** A mode button of the list, by its position in the grid. */
const MODE = { test: 0, flashcards: 1, written: 2, choice: 3, mixed: 4, fullReview: 5 } as const;
const startMode = async (page: Page, position: number) => {
  await page.locator(".mode-grid > button").nth(position).click();
};
const startExam = async (page: Page) => {
  // « Chrono examen » is the last button of the grid, offered on exam lists.
  await page.locator(".mode-grid > button").last().click();
};

interface StoredItem {
  id: string;
  status: string;
  box: number;
  attempts: number;
  correctCount: number;
  wrongCount: number;
}

/** What the app saved of a bundled list: its items' progress overlay. */
const storedList = (page: Page, listId: string) =>
  page.evaluate(
    ({ key, id }) => {
      const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      const lists = Array.isArray(parsed)
        ? (parsed as Array<{ id: string; items: unknown[]; testHistory?: unknown[] }>)
        : [];
      const list = lists.find((entry) => entry.id === id);
      return list
        ? { items: list.items as StoredItem[], testHistory: list.testHistory ?? [] }
        : null;
    },
    { key: LISTS_KEY, id: listId }
  );

const storedItem = async (page: Page, listId: string, cardId: string) =>
  (await storedList(page, listId))?.items.find((item) => item.id === cardId) ?? null;

/** Every card saved with some progress, in a Map by card id. */
const storedItems = async (page: Page, listId: string) =>
  new Map(((await storedList(page, listId))?.items ?? []).map((item) => [item.id, item]));

/**
 * Progress seeded for a bundled list: the cards at `positions` (all of them by
 * default) already tried, in `box`, due — or, from box 5 on, « acquis » and
 * not due for a long while. Written once: a reload sees what the app saved.
 */
const seedProgress = async (
  page: Page,
  listId: string,
  box: number,
  positions?: number[]
) => {
  const cards = hebrewCards(listId);
  const ids = cards
    .filter((_, position) => !positions || positions.includes(position))
    .map((card) => card.id);
  await page.addInitScript(
    ({ key, id, title, itemIds, boxValue }) => {
      if (window.localStorage.getItem(key)) {
        return;
      }
      const stamp = "2020-01-01T00:00:00.000Z";
      const mastered = boxValue >= 5;
      window.localStorage.setItem(
        key,
        JSON.stringify([
          {
            id,
            title,
            language: "Anglais / Français",
            createdAt: stamp,
            updatedAt: stamp,
            testHistory: [],
            items: itemIds.map((itemId) => ({
              id: itemId,
              status: mastered ? "mastered" : "learning",
              attempts: 3,
              correctCount: 3,
              wrongCount: 0,
              correctStreak: 3,
              wrongStreak: 0,
              lastTestedAt: stamp,
              box: boxValue,
              dueAt: mastered ? "2090-01-01T00:00:00.000Z" : "2020-01-10T00:00:00.000Z",
              stability: 30,
              difficulty: 5,
              updatedAt: stamp
            }))
          }
        ])
      );
    },
    { key: LISTS_KEY, id: listId, title: frenchTitleOf(listId), itemIds: ids, boxValue: box }
  );
};

/** The whole text of the screen (what a screen reader reads included). */
const screenText = (page: Page) =>
  page.evaluate(() => {
    const texts = [document.body.innerText];
    document.body
      .querySelectorAll("[aria-label], [title], [placeholder], [alt]")
      .forEach((element) => {
        for (const name of ["aria-label", "title", "placeholder", "alt"]) {
          const value = element.getAttribute(name);
          if (value) {
            texts.push(value);
          }
        }
      });
    return texts.join("\n");
  });

// Words and phrases that could only come from the FRENCH dictionary
// (lib/i18n/fr/*): a button, a label, a verdict. Matched as whole words,
// case-sensitive, so a lowercase English prompt ("acquisition") never hits.
const FRENCH_INTERFACE_WORDS = [
  "Valider",
  "Suivant",
  "Réponse",
  "Quitter",
  "Acquis",
  "À revoir",
  "Je ne sais pas",
  "Bonne",
  "Choisis",
  "Tape"
];

const frenchWordsIn = (text: string) =>
  FRENCH_INTERFACE_WORDS.filter((word) =>
    new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, "u").test(text)
  );

/** No French interface word anywhere on the screen, attributes included. */
const expectNoFrenchWords = async (page: Page, where: string) => {
  const text = await screenText(page);
  expect(frenchWordsIn(text), `French interface words on the Hebrew screen « ${where} »`).toEqual([]);
  // And the screen does speak Hebrew.
  expect(text, `no Hebrew at all on « ${where} »`).toMatch(HEBREW_LETTER);
};

// ---------------------------------------------------------------------------
// The quiz screen, by structure
// ---------------------------------------------------------------------------

const radios = (page: Page) => page.locator(".choice-grid [role=radio]");
const submitButton = (page: Page) => page.locator(".quiz-actions button[type=submit]");
/** « Suivant » / « Terminer »: the last button of the actions once answered. */
const nextButton = (page: Page) => page.locator(".quiz-actions button").last();
/** « Je ne sais pas »: the first button of the actions, before an answer. */
const dontKnowButton = (page: Page) => page.locator(".quiz-actions button[type=button]").first();
const counter = (page: Page) => page.locator(".study-count");
const exitButton = (page: Page) => page.locator(".study-exit");
const writtenField = (page: Page) => page.locator("#written-answer");

const optionTexts = async (page: Page) => (await radios(page).allInnerTexts()).map(squash);

/** The cards of a list, by what the question shows: the word, or the translation. */
const byField = (cards: HebrewCard[], field: "word" | "translation") => {
  const map = new Map<string, HebrewCard>();
  for (const card of cards) {
    const key = squash(card[field]);
    expect(map.has(key), `two cards of the list show "${key}"`).toBe(false);
    map.set(key, card);
  }
  return map;
};

/** Picks an option (the right one, or the first wrong one) and validates. */
const answerChoice = async (page: Page, right: string, wantRight: boolean) => {
  const options = await optionTexts(page);
  const rightIndex = options.indexOf(squash(right));
  expect(rightIndex, `the answer "${right}" is among the options ${JSON.stringify(options)}`).toBeGreaterThanOrEqual(0);
  const index = wantRight ? rightIndex : options.findIndex((_, position) => position !== rightIndex);
  await radios(page).nth(index).click();
  await submitButton(page).click();
  await expect(feedback(page)).toHaveClass(wantRight ? CORRECT : WRONG);
};

/** « Suivant » / « Terminer », then waits for what comes next. */
const goNext = async (page: Page) => {
  await nextButton(page).click();
  await expect
    .poll(async () => (await feedback(page).count()) === 0)
    .toBe(true);
};

/** Runs a quiz until its score screen shows, `act` answering each question. */
const playUntilScore = async (
  page: Page,
  act: (info: { prompt: string; retry: boolean; position: number }) => Promise<void>
) => {
  for (let position = 0; position < 200; position += 1) {
    await expect(page.locator(".question-card, .score-view").first()).toBeVisible();
    if ((await page.locator(".score-view").count()) > 0) {
      return;
    }
    const prompt = await readPrompt(page);
    const retry = (await page.locator(".quiz-retry-badge").count()) > 0;
    await act({ prompt, retry, position });
    await goNext(page);
  }
  throw new Error("the quiz never reached its score screen");
};

const scorePercent = async (page: Page) =>
  Number(await page.locator(".score-ring span").innerText());

// ---------------------------------------------------------------------------
// 1. Multiple choice, to the score
// ---------------------------------------------------------------------------

test("a multiple-choice quiz in Hebrew: English prompt, Hebrew options, verdicts, score and saved progress", async ({
  page
}) => {
  // 51 questions played one by one: more than the 30 s of a test when the
  // whole suite runs beside it.
  test.slow();
  const cards = hebrewCards(AMIRNET_LIST);
  const byWord = byField(cards, "word");
  await openList(page, AMIRNET_LIST);
  await startMode(page, MODE.choice);

  await expect(counter(page)).toHaveText(`1 / ${cards.length}`);

  const outcomes = new Map<string, boolean>();
  const retried: string[] = [];
  let checkedOptions = false;
  const MISS_AT = 2; // the third question is the one missed

  await playUntilScore(page, async ({ prompt, retry, position }) => {
    const card = byWord.get(prompt);
    expect(card, `"${prompt}" is a card of the list`).toBeDefined();
    if (!card) {
      return;
    }

    // The prompt is the English headword, the options are Hebrew glosses —
    // the answer is the bundle's `he.translation`.
    expect(prompt).not.toMatch(HEBREW_LETTER);
    if (!checkedOptions) {
      const options = await optionTexts(page);
      expect(options).toHaveLength(4);
      for (const option of options) {
        expect(option, "every option is Hebrew").toMatch(HEBREW_LETTER);
      }
      expect(options).toContain(squash(card.translation));
      checkedOptions = true;
    }

    if (retry) {
      // The missed card comes back, practice only: answered right this time.
      retried.push(prompt);
      await answerChoice(page, card.translation, true);
      return;
    }

    const wantRight = position !== MISS_AT;
    await answerChoice(page, card.translation, wantRight);
    outcomes.set(card.id, wantRight);
    // The verdict shows on the options themselves.
    if (!wantRight) {
      await expect(page.locator(".choice-option-wrong")).toHaveCount(1);
    }
    await expect(page.locator(".choice-option-correct")).toHaveCount(1);
  });

  // 50 first answers, one of them wrong: 49 / 50.
  expect(outcomes.size).toBe(cards.length);
  const missedId = [...outcomes].find(([, right]) => !right)?.[0] ?? "";
  expect(missedId).not.toBe("");
  expect(retried).toEqual([cards.find((card) => card.id === missedId)?.word]);
  expect(await scorePercent(page)).toBe(Math.round((49 / cards.length) * 100));
  const summary = await page.locator(".score-hero h2").innerText();
  expect(summary).toContain("49");
  expect(summary).toContain(String(cards.length));
  await expectHebrewDocument(page);
  await expectNoFrenchWords(page, "score");

  // Saved under the card ids French uses: `<list>-term-NNN`, position in the bundle.
  expect(missedId).toMatch(new RegExp(`^${AMIRNET_LIST}-term-\\d{3}$`));
  await expect
    .poll(async () => (await storedItems(page, AMIRNET_LIST)).size)
    .toBe(cards.length);
  const saved = await storedItems(page, AMIRNET_LIST);
  for (const card of cards) {
    const item = saved.get(card.id);
    expect(item, `progress saved for ${card.id}`).toBeDefined();
    if (card.id === missedId) {
      // The retry is practice only: the miss is the card's one attempt.
      expect(item).toMatchObject({ box: 0, status: "learning", attempts: 1, wrongCount: 1, correctCount: 0 });
    } else {
      expect(item).toMatchObject({ box: 1, status: "learning", attempts: 1, correctCount: 1, wrongCount: 0 });
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Written answers
// ---------------------------------------------------------------------------

const FINAL_TO_REGULAR: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
const hasFinalLetter = (text: string) => /[ךםןףץ]/.test(text);
const withoutFinalLetters = (text: string) =>
  text.replace(/[ךםןףץ]/g, (letter) => FINAL_TO_REGULAR[letter]);
const plainPieces = (card: HebrewCard) => card.translation.split(",").map((piece) => piece.trim());
const isOneShortWord = (card: HebrewCard) =>
  !/[,;/():\s]/.test(card.translation) && card.translation.length >= 5 && card.altAnswers.length === 0;
const hasCleanSynonyms = (card: HebrewCard) =>
  !/[;/():]/.test(card.translation) &&
  plainPieces(card).length >= 2 &&
  plainPieces(card).every((piece) => piece.split(/\s+/).length <= 3);

/** One letter of the answer swapped for another: a typo of one letter. */
const withOneTypo = (word: string) => {
  const letters = Array.from(word);
  letters[1] = letters[1] === "ש" ? "ת" : "ש";
  return letters.join("");
};

test("written answers in Hebrew: exact, a synonym and a final letter are accepted; a typo is a miss with its correction, and « I was right » overrides it", async ({
  page
}) => {
  const cards = hebrewCards(AMIRNET_LIST);
  const byWord = byField(cards, "word");
  // The bundle must keep offering a card for each scenario.
  expect(cards.filter(isOneShortWord).length).toBeGreaterThan(2);
  expect(cards.filter((card) => hasFinalLetter(card.translation) && !/[,;/()]/.test(card.translation) && card.translation.split(/\s+/).length <= 3).length).toBeGreaterThan(2);
  expect(cards.filter(hasCleanSynonyms).length).toBeGreaterThan(2);

  await openList(page, AMIRNET_LIST);
  await startMode(page, MODE.written);
  await expect(counter(page)).toHaveText(`1 / ${cards.length}`);

  const pending = new Set(["typo", "final", "synonym", "exact"]);
  const type = async (answer: string) => {
    await expect(writtenField(page)).toBeVisible();
    await writtenField(page).fill(answer);
    await submitButton(page).click();
  };

  for (let guard = 0; guard < cards.length && pending.size > 0; guard += 1) {
    const prompt = await readPrompt(page);
    const card = byWord.get(prompt);
    expect(card, `"${prompt}" is a card of the list`).toBeDefined();
    if (!card) {
      return;
    }
    // Written mode, always written: no option to click.
    await expect(radios(page)).toHaveCount(0);
    expect(prompt).not.toMatch(HEBREW_LETTER);

    if (pending.has("typo") && isOneShortWord(card)) {
      pending.delete("typo");
      const typed = withOneTypo(card.translation);
      await type(typed);
      // A miss, with the word-by-word correction: one chip, « misspelled »,
      // showing the right spelling.
      await expect(feedback(page)).toHaveClass(WRONG);
      await expect(page.locator(".answer-diff .diff-word")).toHaveCount(1);
      await expect(page.locator(".answer-diff .diff-word-misspelled")).toHaveCount(1);
      await expect(page.locator(".answer-diff .diff-word-expected")).toHaveText(card.translation);
      await expect(page.locator(".answer-diff .diff-typed")).toHaveText(typed);
      // « I was right »: the first of the two buttons of an answered question.
      await expect(page.locator(".quiz-actions button")).toHaveCount(2);
      await page.locator(".quiz-actions button").first().click();
      await expect(feedback(page)).toHaveClass(CORRECT);
      await expect(page.locator(".answer-diff")).toHaveCount(0);
    } else if (pending.has("final") && hasFinalLetter(card.translation) && !/[,;/()]/.test(card.translation) && card.translation.split(/\s+/).length <= 3) {
      pending.delete("final");
      // The same word with a regular letter where a final one belongs (a
      // keyboard that gives either): accepted.
      const typed = withoutFinalLetters(card.translation);
      expect(typed).not.toBe(card.translation);
      await type(typed);
      await expect(feedback(page)).toHaveClass(CORRECT);
    } else if (pending.has("synonym") && hasCleanSynonyms(card)) {
      pending.delete("synonym");
      // One of the listed synonyms alone: the last of « א, ב ».
      const pieces = plainPieces(card);
      await type(pieces[pieces.length - 1]);
      await expect(feedback(page)).toHaveClass(CORRECT);
    } else if (pending.has("exact") && (pending.size === 1 || guard >= 4)) {
      pending.delete("exact");
      await type(card.translation);
      await expect(feedback(page)).toHaveClass(CORRECT);
    } else {
      await type(card.translation);
      await expect(feedback(page)).toHaveClass(CORRECT);
    }
    await expectNoFrenchWords(page, "written quiz, answered");
    await goNext(page);
  }

  expect([...pending], "scenarios never met in the list").toEqual([]);
  await exitButton(page).click();
  await expect(page.locator(".mode-grid")).toBeVisible();
});

// ---------------------------------------------------------------------------
// 3. « I don't know »
// ---------------------------------------------------------------------------

test("« I don't know » in Hebrew sends the card back to box 0 and shows the answer", async ({
  page
}) => {
  const cards = hebrewCards(AMIRNET_LIST);
  const byWord = byField(cards, "word");
  // Every card well along its schedule (box 3), so that box 0 is a real reset.
  await seedProgress(page, AMIRNET_LIST, 3);
  await openList(page, AMIRNET_LIST);
  await startMode(page, MODE.written);

  const prompt = await readPrompt(page);
  const card = byWord.get(prompt);
  expect(card, `"${prompt}" is a card of the list`).toBeDefined();
  if (!card) {
    return;
  }
  expect(await storedItem(page, AMIRNET_LIST, card.id)).toMatchObject({ box: 3 });

  await writtenField(page).fill("שגוי");
  await dontKnowButton(page).click();

  // The answer is shown, as a miss that says it was not known: no diff of
  // what was typed, no « I was right ».
  await expect(feedback(page)).toHaveClass(WRONG);
  await expect(feedback(page)).toHaveClass(/dont-know/);
  await expect(feedback(page)).toContainText(squash(card.translation));
  await expect(page.locator(".answer-diff")).toHaveCount(0);
  await expect(page.locator(".quiz-actions button")).toHaveCount(1);
  await expect(writtenField(page)).toBeDisabled();
  await expect(writtenField(page)).toHaveValue("");
  await expectNoFrenchWords(page, "« I don't know »");

  // Saved on « next »: back to box 0, a miss under the card's own id.
  await goNext(page);
  await expect
    .poll(async () => storedItem(page, AMIRNET_LIST, card.id))
    .toMatchObject({ box: 0, status: "learning", attempts: 4, wrongCount: 1 });
});

// ---------------------------------------------------------------------------
// 4. Flashcards
// ---------------------------------------------------------------------------

const COURSE_FLASHCARD_LIST = "perso-compta-bases";

/** The centre of an element, to swipe from. */
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  expect(box, "the element is on screen").not.toBeNull();
  return { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 };
};

const swipe = async (page: Page, dx: number) => {
  const stage = page.locator(".flashcard-stage");
  // The deck moves when a card is assessed (it leaves, the next one arrives):
  // swipe once the stage has stopped, like a thumb would.
  await expect(stage).not.toHaveClass(/is-exiting/);
  let { x, y } = await centreOf(stage);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.waitForTimeout(60);
    const again = await centreOf(stage);
    if (Math.abs(again.x - x) < 0.5 && Math.abs(again.y - y) < 0.5) {
      break;
    }
    ({ x, y } = again);
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 3, y, { steps: 4 });
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
};

/**
 * A card with hand-written options is shown the other way round, sentence
 * first (the list's order cards, its journal entries…): its `translation` on
 * the front, its `word` on the back. Every other course card: the term, then
 * its definition.
 */
const faceOf = (card: HebrewCard) =>
  card.distractors.length >= 3
    ? { front: card.translation, back: card.word }
    : { front: card.word, back: card.translation };

/**
 * Where the buttons of the action row are. The gesture is physical in both
 * languages (right masters, left sends to review), so the row is not mirrored
 * with the page: « mastered », its last button, ends it — on the right half,
 * every button of its own line on its left, nothing below it and nothing to
 * its right. A mirrored row would put it first, on the left of its line.
 *
 * Only that much holds on every machine. On a phone the row wraps, and how it
 * wraps depends on the « listen » button, which exists only where a voice can
 * read the card's language (a Mac has a Hebrew voice, a CI runner has none):
 * with it « to review » is on the line above and left of « mastered »;
 * without it, right above « mastered », in the same column. So « to review »
 * is left of « mastered » only where the row is a single line.
 */
const expectPhysicalActionRow = async (page: Page) => {
  const actions = page.locator(".flashcard-actions > button");
  const count = await actions.count();
  const mastered = await centreOf(actions.last());
  let besideMastered = 0;
  for (let position = 0; position < count - 1; position += 1) {
    const other = await centreOf(actions.nth(position));
    const place = `button ${position + 1} of ${count}`;
    if (Math.abs(other.y - mastered.y) < 8) {
      besideMastered += 1;
      expect(other.x, `${place}, on the line of « mastered », is on its left`).toBeLessThan(mastered.x);
    } else {
      expect(other.y, `${place} is on a line above « mastered »`).toBeLessThan(mastered.y);
      expect(other.x, `${place} is not to the right of « mastered »`).toBeLessThan(mastered.x + 0.5);
    }
  }
  expect(besideMastered, "« mastered » ends a line it shares").toBeGreaterThan(0);
  const stageX = (await centreOf(page.locator(".flashcard-stage"))).x;
  expect(mastered.x).toBeGreaterThan(stageX);
  // On a wide screen the row is a single line, « to review » left of the
  // card's centre.
  if ((page.viewportSize()?.width ?? 0) >= 760) {
    expect(besideMastered).toBe(count - 1);
    expect((await centreOf(actions.nth(1))).x).toBeLessThan(stageX);
  }
};

test("flashcards in Hebrew on a course list: the Hebrew term, then its definition; right masters (button and swipe), left sends to review", async ({
  page
}) => {
  const cards = hebrewCards(COURSE_FLASHCARD_LIST);
  await openList(page, COURSE_FLASHCARD_LIST, "perso");
  await startMode(page, MODE.flashcards);
  await expect(page.locator(".flashcard-stage")).toBeVisible();
  await expect(counter(page)).toHaveText(`1 / ${cards.length}`);

  // The front is the Hebrew term, the back its Hebrew definition.
  const front = page.locator(".flashcard-front strong");
  const back = page.locator(".flashcard-back strong");
  await expect(front).toHaveText(cards[0].word);
  await expect(back).toHaveText(cards[0].translation);
  expect(cards[0].word).toMatch(HEBREW_LETTER);
  expect(cards[0].translation).toMatch(HEBREW_LETTER);
  await expectNoFrenchWords(page, "flashcards, front");
  await page.locator(".flashcard").click();
  await expect(page.locator(".flashcard")).toHaveClass(/is-flipped/);
  await expectNoFrenchWords(page, "flashcards, back");
  await page.locator(".flashcard").click();
  await expect(page.locator(".flashcard")).not.toHaveClass(/is-flipped/);

  // Where the buttons are, with the voices of this machine (both cases are
  // pinned in the two tests below).
  const actions = page.locator(".flashcard-actions > button");
  const reviewButton = actions.nth(1);
  const masteredButton = actions.last();
  await expectPhysicalActionRow(page);

  // Card 1: the button on the right masters it (one box up: a correct review).
  await masteredButton.click();
  await expect(counter(page)).toHaveText(`2 / ${cards.length}`);
  await expect
    .poll(() => storedItem(page, COURSE_FLASHCARD_LIST, cards[0].id))
    .toMatchObject({ box: 1, attempts: 1, correctCount: 1, wrongCount: 0 });

  // Card 2: a swipe to the RIGHT masters it too.
  await expect(front).toHaveText(faceOf(cards[1]).front);
  await swipe(page, 170);
  await expect(counter(page)).toHaveText(`3 / ${cards.length}`);
  await expect
    .poll(() => storedItem(page, COURSE_FLASHCARD_LIST, cards[1].id))
    .toMatchObject({ box: 1, attempts: 1, correctCount: 1, wrongCount: 0 });

  // Card 3: the button on the left sends it back to review.
  await expect(front).toHaveText(faceOf(cards[2]).front);
  await reviewButton.click();
  await expect(counter(page)).toHaveText(`4 / ${cards.length}`);
  await expect
    .poll(() => storedItem(page, COURSE_FLASHCARD_LIST, cards[2].id))
    .toMatchObject({ box: 0, attempts: 1, correctCount: 0, wrongCount: 1 });

  // Card 4: a swipe to the LEFT does the same.
  await expect(front).toHaveText(faceOf(cards[3]).front);
  await swipe(page, -170);
  await expect(counter(page)).toHaveText(`5 / ${cards.length}`);
  await expect
    .poll(() => storedItem(page, COURSE_FLASHCARD_LIST, cards[3].id))
    .toMatchObject({ box: 0, attempts: 1, correctCount: 0, wrongCount: 1 });

  // Nothing but those four cards was touched.
  expect((await storedItems(page, COURSE_FLASHCARD_LIST)).size).toBe(4);
});

// The test above sees the row as this machine lays it out, and that depends on
// its voices: it passed on a Mac and failed on the CI runner, where the phone
// row wraps another way. Both layouts are pinned here, with a speech engine of
// the test's own, so a run on one machine says what the other will see.
for (const withVoice of [false, true]) {
  test(`flashcards in Hebrew: « mastered » ends the action row ${withVoice ? "with" : "without"} a voice to read the card`, async ({
    page
  }) => {
    await page.addInitScript((hasVoice) => {
      const voices = hasVoice
        ? [{ lang: "he-IL", name: "e2e", voiceURI: "e2e", localService: true, default: true }]
        : [];
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: {
          getVoices: () => voices,
          addEventListener: () => {},
          removeEventListener: () => {},
          cancel: () => {},
          speak: () => {}
        }
      });
    }, withVoice);
    await openList(page, COURSE_FLASHCARD_LIST, "perso");
    await startMode(page, MODE.flashcards);
    await expect(page.locator(".flashcard-stage")).toBeVisible();
    // Undo, to review, flip, (listen,) mastered.
    await expect(page.locator(".flashcard-actions > button")).toHaveCount(withVoice ? 5 : 4);
    await expectPhysicalActionRow(page);
  });
}

// ---------------------------------------------------------------------------
// 5. Hand-written options
// ---------------------------------------------------------------------------

test("a question with hand-written options in Hebrew: four options, the Hebrew answer and three Hebrew traps", async ({
  page
}) => {
  const listId = "perso-compta-comptes";
  const cards = hebrewCards(listId);
  // Every card carries its own Hebrew traps (and a Hebrew answer of its own).
  for (const card of cards) {
    expect(card.distractors.length, `${card.id} has traps`).toBeGreaterThanOrEqual(3);
    for (const text of [card.word, ...card.distractors]) {
      expect(text).toMatch(HEBREW_LETTER);
      expect(text, "no French left in a Hebrew option").not.toMatch(/[A-Za-zÀ-ÿ]{3,}/);
    }
  }
  const byTranslation = byField(cards, "translation");

  await openList(page, listId, "perso");
  await startMode(page, MODE.choice);

  for (let question = 0; question < 6; question += 1) {
    const prompt = await readPrompt(page);
    const card = byTranslation.get(prompt);
    expect(card, `"${prompt}" is a card of the list`).toBeDefined();
    if (!card) {
      return;
    }
    await expect(writtenField(page)).toHaveCount(0);
    await expect(radios(page)).toHaveCount(4);
    const options = await optionTexts(page);

    // The Hebrew answer, and three of the card's own Hebrew traps — nothing
    // drawn from another card.
    expect(options).toContain(squash(card.word));
    const traps = options.filter((option) => option !== squash(card.word));
    expect(traps).toHaveLength(3);
    const allowed = card.distractors.map(squash);
    for (const trap of traps) {
      expect(allowed, `"${trap}" is one of the traps of ${card.id}`).toContain(trap);
    }
    expect(new Set(options).size).toBe(4);

    await answerChoice(page, card.word, question % 2 === 0);
    await expectNoFrenchWords(page, "hand-written options, answered");
    await goNext(page);
  }
});

// ---------------------------------------------------------------------------
// 6. Formulas
// ---------------------------------------------------------------------------

test("a formula answer in Hebrew is always multiple choice, rendered by KaTeX", async ({
  page
}) => {
  // The learner's own list, term → formula: every bundled formula list is now
  // made of questions with hand-written options (next test).
  const cards = [
    ["ממוצע", "$\\dfrac{\\sum X}{n}$"],
    ["צפיפות", "$\\dfrac{f}{L}$"],
    ["מקדם ההשתנות", "$\\dfrac{\\sigma}{\\bar{X}}$"],
    ["ציון תקן", "$\\dfrac{X - \\bar{X}}{\\sigma}$"],
    ["שיפוע", "$\\hat{\\beta}$"]
  ].map(([word, translation], index) => ({ id: `formula-${index}`, word, translation }));
  await page.addInitScript(
    ({ key, items }) => {
      if (!window.localStorage.getItem(key)) {
        const stamp = "2026-01-01T00:00:00.000Z";
        window.localStorage.setItem(
          key,
          JSON.stringify([
            { id: "e2e-formulas", title: "נוסחאות", createdAt: stamp, updatedAt: stamp, items, testHistory: [] }
          ])
        );
      }
    },
    { key: LISTS_KEY, items: cards }
  );
  await seedLocale(page, "he");
  await seedExamChoice(page, "perso");
  await page.goto("/?list=e2e-formulas");
  await expectHebrewDocument(page);
  await expect(page.locator("#detail-title")).toHaveText("נוסחאות");
  // Written mode: a formula must still never be typed.
  await startMode(page, MODE.written);

  for (let position = 0; position < cards.length; position += 1) {
    const prompt = await readPrompt(page);
    expect(cards.map((card) => card.word)).toContain(prompt);
    await expect(writtenField(page)).toHaveCount(0);
    await expect(page.locator(".choice-grid[role=radiogroup]")).toBeVisible();
    await expect(radios(page)).toHaveCount(4);
    for (const option of await radios(page).all()) {
      await expect(option.locator(".katex")).not.toHaveCount(0);
      // Rendered, not the source: no raw `$…$` on screen.
      expect(await option.innerText()).not.toContain("$");
    }
    await radios(page).first().click();
    await submitButton(page).click();
    await expect(feedback(page)).toBeVisible();
    await expect(feedback(page).locator(".katex, .answer-feedback-text")).not.toHaveCount(0);
    await goNext(page);
  }
});

test("a statistics list asks its formulas among its own formulas, in Hebrew", async ({ page }) => {
  const listId = "perso-stats-regression";
  const formulas = hebrewCards(listId).filter((card) => /^\$[^$]+\$$/.test(card.word));
  expect(formulas.length).toBeGreaterThan(2);
  const prompts = new Set(formulas.map((card) => squash(card.translation.replace(/\$[^$]*\$/g, ""))));

  await openList(page, listId, "perso");
  // Every card is a question: the grid has no written mode to offer.
  await startMode(page, MODE.test);
  let seen = 0;
  for (let position = 0; position < hebrewCards(listId).length && seen < 1; position += 1) {
    await expect(writtenField(page)).toHaveCount(0);
    await expect(radios(page)).toHaveCount(4);
    if (prompts.has(squash(await readPrompt(page)))) {
      seen += 1;
      for (const option of await radios(page).all()) {
        await expect(option.locator(".katex")).not.toHaveCount(0);
        expect(await option.innerText()).not.toContain("$");
      }
    }
    await radios(page).first().click();
    await submitButton(page).click();
    await expect(feedback(page)).toBeVisible();
    await goNext(page);
  }
  expect(seen).toBe(1);
});

// ---------------------------------------------------------------------------
// 7. A mock exam
// ---------------------------------------------------------------------------

// lib/i18n/he/exams.ts `mock.numbered(1)`.
const MOCK_ONE = "סימולציה 1";
const MOCK_QUESTIONS = 18;

test("a mock exam in Hebrew: rules dialog, blind answers, pause and resume, stop, score and last result", async ({
  page
}) => {
  await openLibrary(page);
  const mockCard = page.locator(".mock-card").filter({ hasText: MOCK_ONE });
  await expect(mockCard).toHaveCount(1);
  await expect(mockCard).toContainText(String(MOCK_QUESTIONS));
  await expect(mockCard.locator(".mock-card-status")).toHaveCount(0);

  // The rules open first; starting is the dialog's primary button.
  await mockCard.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".mock-rules")).toBeVisible();
  await expect(dialog.locator(".mock-rules-summary")).toContainText(String(MOCK_QUESTIONS));
  expect(await dialog.innerText()).toMatch(HEBREW_LETTER);
  expect(frenchWordsIn(await dialog.innerText())).toEqual([]);
  await dialog.locator(".modal-footer button").last().click();
  await expect(dialog).toBeHidden();

  await expect(page.locator(".quiz-prompt h2")).toBeVisible();
  await expectHebrewDocument(page);
  await expect(counter(page)).toHaveText(`1 / ${MOCK_QUESTIONS}`);
  await expect(page.locator(".exam-timer")).toBeVisible();
  await expect(page.locator(".exam-part")).toBeVisible();
  await expectNoFrenchWords(page, "mock exam, question");

  // Blind: answering gives no verdict, the next question comes at once.
  await radios(page).first().click();
  await submitButton(page).click();
  await expect(counter(page)).toHaveText(`2 / ${MOCK_QUESTIONS}`);
  await expect(feedback(page)).toHaveCount(0);
  await expect(page.locator(".choice-option-correct, .choice-option-wrong")).toHaveCount(0);
  await expect(page.locator(".exam-pause-button")).toBeVisible();

  // Pause hides the question and stops the clock; resume brings it back.
  const prompt = await readPrompt(page);
  await page.locator(".exam-pause-button").click();
  await expect(page.locator(".exam-paused")).toBeVisible();
  await expect(page.locator(".quiz-prompt")).toHaveCount(0);
  await expect(radios(page)).toHaveCount(0);
  await expect(page.locator(".exam-timer-paused")).toBeVisible();
  await expectNoFrenchWords(page, "mock exam, paused");
  const frozen = await page.locator(".exam-timer").innerText();
  await page.waitForTimeout(1500);
  expect(await page.locator(".exam-timer").innerText()).toBe(frozen);
  // « Stop » then « Resume »: the primary one, the last of the two.
  await page.locator(".exam-paused .quiz-actions button").last().click();
  await expect(page.locator(".exam-paused")).toHaveCount(0);
  await expect(page.locator(".quiz-prompt h2")).toHaveText(prompt);
  await expect(counter(page)).toHaveText(`2 / ${MOCK_QUESTIONS}`);

  // A second answer, then stop: the link under the form opens the dialog,
  // its last button confirms.
  await radios(page).first().click();
  await submitButton(page).click();
  await expect(counter(page)).toHaveText(`3 / ${MOCK_QUESTIONS}`);
  await page.locator(".exam-stop-link").click();
  const stopDialog = page.getByRole("dialog");
  await expect(stopDialog).toBeVisible();
  // It counts what is left: 16 questions unanswered.
  await expect(stopDialog).toContainText(String(MOCK_QUESTIONS - 2));
  await stopDialog.locator(".modal-footer button").last().click();

  // The score: the two answers are corrected, the 16 others count as unanswered.
  await expect(page.locator(".score-view")).toBeVisible();
  await expectHebrewDocument(page);
  await expect(page.locator(".exam-timeout-notice")).toBeVisible();
  await expect(page.locator(".score-unanswered")).toContainText(String(MOCK_QUESTIONS - 2));
  await expect(page.locator(".attempt-card")).toHaveCount(2);
  const percent = await scorePercent(page);
  expect(percent).toBeLessThanOrEqual(Math.round((2 / MOCK_QUESTIONS) * 100));
  await expectNoFrenchWords(page, "mock exam, score");

  // Back to the library: the mock's card carries its last result — the same
  // count the score showed.
  await page.locator(".score-actions button").last().click();
  await expect(page.locator(".mock-card").first()).toBeVisible();
  const status = mockCard.locator(".mock-card-status");
  await expect(status).toHaveCount(1);
  await expect(status).not.toHaveClass(/mock-card-status-live/);
  const match = /(\d+)\s*\/\s*(\d+)/.exec(await status.innerText());
  expect(match, `a « correct / total » result on the card: ${await status.innerText()}`).not.toBeNull();
  expect(Number(match?.[2])).toBe(MOCK_QUESTIONS);
  expect(Math.round((Number(match?.[1]) / MOCK_QUESTIONS) * 100)).toBe(percent);
  // The other mocks have none.
  await expect(page.locator(".mock-card-status")).toHaveCount(1);
});

// ---------------------------------------------------------------------------
// 8. The Chrono examen
// ---------------------------------------------------------------------------

const clockSeconds = async (page: Page) => {
  const match = /(\d+):(\d+)/.exec(await page.locator(".exam-timer").innerText());
  expect(match, "a mm:ss clock").not.toBeNull();
  return Number(match?.[1]) * 60 + Number(match?.[2]);
};

test("the Chrono examen in Hebrew: a series of 8, a running clock, and quitting records no history entry", async ({
  page
}) => {
  const cards = hebrewCards(AMIRNET_LIST);
  const byWord = byField(cards, "word");
  const SERIES = 8; // EXAMS.amirnet.seriesLength
  await openList(page, AMIRNET_LIST);
  await startExam(page);

  await expect(page.locator(".quiz-prompt h2")).toBeVisible();
  await expect(counter(page)).toHaveText(`1 / ${SERIES}`);
  await expect(page.locator(".exam-timer")).toBeVisible();
  await expectNoFrenchWords(page, "Chrono examen");

  // 8 × 60 s on the clock, and it runs.
  const start = await clockSeconds(page);
  expect(start).toBeLessThanOrEqual(SERIES * 60);
  expect(start).toBeGreaterThan(SERIES * 60 - 30);
  await expect.poll(() => clockSeconds(page), { timeout: 10_000 }).toBeLessThan(start);

  // A real answer first: its progress is kept even when the series is dropped.
  const prompt = await readPrompt(page);
  const card = byWord.get(prompt);
  expect(card, `"${prompt}" is a card of the list`).toBeDefined();
  if (!card) {
    return;
  }
  await answerChoice(page, card.translation, true);
  await goNext(page);
  await expect(counter(page)).toHaveText(`2 / ${SERIES}`);

  // The labelled way out, behind a confirmation: « keep going » changes
  // nothing…
  await page.locator(".exam-quit").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".exam-quit-lead")).toBeVisible();
  expect(frenchWordsIn(await dialog.innerText())).toEqual([]);
  await dialog.locator(".modal-footer button").first().click();
  await expect(dialog).toBeHidden();
  await expect(counter(page)).toHaveText(`2 / ${SERIES}`);

  // …and « quit » (the last button) drops the series: back on the list, no
  // history entry, no saved session, the answered card still in the SRS.
  await page.locator(".exam-quit").click();
  await expect(dialog).toBeVisible();
  await dialog.locator(".modal-footer button").last().click();
  await expect(page.locator(".mode-grid")).toBeVisible();
  await expect(page.locator(".quiz-view")).toHaveCount(0);
  await expectHebrewDocument(page);

  const list = await storedList(page, AMIRNET_LIST);
  expect(list?.testHistory ?? []).toHaveLength(0);
  expect(list?.items.find((item) => item.id === card.id)).toMatchObject({ attempts: 1, correctCount: 1 });
  expect(
    await page.evaluate((key) => Object.keys(JSON.parse(window.localStorage.getItem(key) ?? "{}")), SESSIONS_KEY)
  ).toEqual([]);
});

// ---------------------------------------------------------------------------
// 9. The page itself
// ---------------------------------------------------------------------------

/** The numbers inside an element, with their on-screen left edge. */
const numbersOnScreen = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const element = document.querySelector(target);
    const found: Array<{ text: string; left: number; order: number }> = [];
    if (!element) {
      return found;
    }
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let order = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent ?? "";
      for (const match of value.matchAll(/\d+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index ?? 0);
        range.setEnd(node, (match.index ?? 0) + match[0].length);
        found.push({ text: match[0], left: range.getBoundingClientRect().left, order });
        order += 1;
      }
    }
    return found;
  }, selector);

test("the Hebrew page: right to left, a counter read « 1 / 50 », no French word on an exercise screen", async ({
  page
}) => {
  const cards = hebrewCards(AMIRNET_LIST);
  const byWord = byField(cards, "word");
  await openList(page, AMIRNET_LIST);
  await expectHebrewDocument(page);
  await expectNoFrenchWords(page, "list");

  // The quiz: the counter, whole.
  await startMode(page, MODE.choice);
  await expect(counter(page)).toHaveText(`1 / ${cards.length}`);
  expect(squash(await counter(page).innerText())).toBe(`1 / ${cards.length}`);
  // Its numbers read left to right on screen: « 1 » is to the left of « 50 »
  // (a plain right-to-left line would swap them).
  const numbers = await numbersOnScreen(page, ".study-count");
  expect(numbers.map((entry) => entry.text)).toEqual(["1", String(cards.length)]);
  expect(numbers[0].left, "« 1 » is left of « 50 »").toBeLessThan(numbers[1].left);
  await expect(counter(page)).toHaveCSS("direction", "ltr");
  await expectHebrewDocument(page);
  await expectNoFrenchWords(page, "quiz, question");

  const prompt = await readPrompt(page);
  const card = byWord.get(prompt);
  expect(card).toBeDefined();
  if (!card) {
    return;
  }
  await answerChoice(page, card.translation, false);
  await expectNoFrenchWords(page, "quiz, wrong answer");
  await goNext(page);
  // The missed card is queued to come back (in-session retry): one more question.
  await expect(counter(page)).toHaveText(`2 / ${cards.length + 1}`);
  const second = await numbersOnScreen(page, ".study-count");
  expect(second[0].left).toBeLessThan(second[1].left);
  await exitButton(page).click();
  await expect(page.locator(".mode-grid")).toBeVisible();

  // The written quiz.
  await startMode(page, MODE.written);
  await expect(writtenField(page)).toBeVisible();
  await expectNoFrenchWords(page, "written quiz");
  await exitButton(page).click();

  // The flashcards, both faces.
  await startMode(page, MODE.flashcards);
  await expect(page.locator(".flashcard-stage")).toBeVisible();
  await expect(counter(page)).toHaveText(`1 / ${cards.length}`);
  const deck = await numbersOnScreen(page, ".study-count");
  expect(deck[0].left).toBeLessThan(deck[1].left);
  await expectNoFrenchWords(page, "flashcards");
  await page.locator(".flashcard").click();
  await expectNoFrenchWords(page, "flashcards, back");
  await exitButton(page).click();

  // The Chrono examen, and its count out of 8.
  await startExam(page);
  await expect(counter(page)).toHaveText("1 / 8");
  await expectNoFrenchWords(page, "Chrono examen");
  await expect(counter(page)).toHaveCSS("direction", "ltr");
  await exitButton(page).click();
  await expect(page.locator(".mode-grid")).toBeVisible();
});

// ---------------------------------------------------------------------------
// 10. Changing language in the middle
// ---------------------------------------------------------------------------

const progressedRows = (page: Page, status: "mastered" | "learning") =>
  page.locator(`.word-row:has(.status-badge.status-${status})`);
/** The headword of each row (the `strong` of its first side). */
const rowWord = (rows: Locator) => rows.locator(".word-side strong");

/** The topbar's language control (« שפה » / « Langue »), then a language card. */
const switchLanguage = async (page: Page, to: "fr" | "he") => {
  const press = async (button: Locator) => {
    await button.focus();
    await page.keyboard.press("Enter");
  };
  await press(page.locator(".app-topbar .language-toggle"));
  await press(page.getByRole("button", { name: to === "he" ? /^עברית/ : /^Français/ }));
  // With a quiz left unfinished the app asks first (the exercise would be
  // read in another language): confirm with the dialog's last button.
  const dialog = page.getByRole("dialog");
  await expect(page.locator(`html[lang="${to}"]`).or(dialog).first()).toBeAttached();
  if (await dialog.count()) {
    await dialog.locator(".modal-footer button").last().click();
  }
  await expect(page.locator("html")).toHaveAttribute("lang", to);
  await expect(page.locator("html")).toHaveAttribute("dir", to === "he" ? "rtl" : "ltr");
};

test("progress made in a Hebrew exercise is there after switching to French on the same list, and back", async ({
  page
}) => {
  const cards = hebrewCards(AMIRNET_LIST);
  const french = frenchCards(AMIRNET_LIST);
  const byWord = byField(cards, "word");
  // One card is already « acquis » (and not due for a long while, so no
  // exercise asks it again): the exercises below add two cards « en cours ».
  const MASTERED_AT = 10;
  await seedProgress(page, AMIRNET_LIST, 5, [MASTERED_AT]);
  await openList(page, AMIRNET_LIST);

  // In Hebrew: the first flashcard is marked « acquis » (one box up)…
  await startMode(page, MODE.flashcards);
  await expect(page.locator(".flashcard-stage")).toBeVisible();
  await page.locator(".flashcard-actions > button").last().click();
  await expect(counter(page)).toHaveText(`2 / ${cards.length}`);
  await exitButton(page).click();
  await expect(page.locator(".mode-grid")).toBeVisible();

  // …and one quiz question is answered right.
  await startMode(page, MODE.choice);
  const prompt = await readPrompt(page);
  const card = byWord.get(prompt);
  expect(card, `"${prompt}" is a card of the list`).toBeDefined();
  if (!card) {
    return;
  }
  expect([cards[0].id, cards[MASTERED_AT].id]).not.toContain(card.id);
  await answerChoice(page, card.translation, true);
  await goNext(page);
  await exitButton(page).click();
  await expect(page.locator(".mode-grid")).toBeVisible();

  // The same three cards in either language: the headword is English in both,
  // the other side of the row speaks the language of the page.
  const expectProgress = async (language: "fr" | "he") => {
    const cardsIn = language === "he" ? cards : french;
    await expect(page.locator(".word-row")).toHaveCount(cards.length);
    await expect(progressedRows(page, "mastered")).toHaveCount(1);
    await expect(progressedRows(page, "learning")).toHaveCount(2);
    await expect(rowWord(progressedRows(page, "mastered"))).toHaveText(cardsIn[MASTERED_AT].word);
    await expect
      .poll(async () => (await rowWord(progressedRows(page, "learning")).allInnerTexts()).sort())
      .toEqual([cardsIn[0].word, card.word].sort());
    const gloss = progressedRows(page, "mastered").locator(".word-side").nth(1);
    if (language === "he") {
      await expect(gloss).toContainText(HEBREW_LETTER);
    } else {
      await expect(gloss).not.toContainText(HEBREW_LETTER);
    }
  };
  await expectProgress("he");
  await expect
    .poll(async () => (await storedItems(page, AMIRNET_LIST)).size)
    .toBe(3);
  const savedInHebrew = await storedItems(page, AMIRNET_LIST);
  expect(savedInHebrew.get(cards[MASTERED_AT].id)).toMatchObject({ status: "mastered", box: 5 });
  expect(savedInHebrew.get(cards[0].id)).toMatchObject({ status: "learning", box: 1, attempts: 1 });
  expect(savedInHebrew.get(card.id)).toMatchObject({ status: "learning", box: 1, attempts: 1, correctCount: 1 });

  // French: the same list, the same cards, the same progress.
  await switchLanguage(page, "fr");
  await expect(page.locator("#detail-title")).toHaveText(frenchTitleOf(AMIRNET_LIST));
  await expectProgress("fr");
  expect(await storedItems(page, AMIRNET_LIST)).toEqual(savedInHebrew);

  // And back in Hebrew, nothing was lost on the way.
  await switchLanguage(page, "he");
  await expect(page.locator("#detail-title")).toHaveText(hebrewTitleOf(AMIRNET_LIST));
  await expectProgress("he");
  expect(await storedItems(page, AMIRNET_LIST)).toEqual(savedInHebrew);
});
