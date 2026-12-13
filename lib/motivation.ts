// A word of encouragement every ten words: the quiz and the flashcards count
// the words worked on in the session and, at 10, 20, 30…, show one of these
// phrases in a passing toast (components/MotivationToast.tsx).
//
// Written for young adults preparing AMIRNET or YAEL: tutoiement, warm but not
// childish, and no agreement with the learner's gender (« tu avances bien »
// rather than « tu es lancé »), since nothing tells us who is reading.
//
// Pure and framework-free, like the rest of lib/: the components own the count
// and remember the last phrase shown. Keep each phrase short (about 40
// characters): on a 375px phone the toast then stays on one line, over the
// logo and clear of the exercise.

// The phrases themselves live in the dictionary (lib/i18n/<locale>/motivation.ts).

import { MESSAGES, type Messages } from "./i18n/index.ts";

/** A toast every this many words. */
export const MOTIVATION_STEP = 10;

/**
 * The toast templates in the language of `messages` (French by default), in
 * draw order. `{n}` is replaced by the count.
 */
export const motivationPhrases = (messages: Messages = MESSAGES.fr): readonly string[] =>
  Object.values(messages.motivation.toasts);

/** The toast templates in French. A component uses `motivationPhrases`. */
export const MOTIVATION_PHRASES: readonly string[] = motivationPhrases();

const fill = (template: string, count: number) =>
  template.split("{n}").join(String(count));

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whether `text` is this template, whatever count filled it: the previous
// phrase was shown at another count, and the same sentence with a new number
// would still read as a repeat.
const isFromTemplate = (template: string, text: string) =>
  new RegExp(`^${template.split("{n}").map(escapeRegExp).join("\\d+")}$`).test(text);

/**
 * The phrase to show once `count` words are done, or null when `count` is not
 * a milestone (a positive multiple of MOTIVATION_STEP). Never the same phrase
 * as `previous`, even with another number in it. `random` is injectable for
 * tests and returns a number in [0, 1), like Math.random. In the language of
 * `messages` (French by default).
 */
export const motivationFor = (
  count: number,
  previous?: string | null,
  random: () => number = Math.random,
  messages: Messages = MESSAGES.fr
): string | null => {
  if (!Number.isInteger(count) || count <= 0 || count % MOTIVATION_STEP !== 0) {
    return null;
  }

  const phrases = motivationPhrases(messages);
  const candidates = previous
    ? phrases.filter((template) => !isFromTemplate(template, previous))
    : phrases;
  const pool = candidates.length ? candidates : phrases;
  const pick = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));

  return fill(pool[pick], count);
};

// A low score gets words, not confetti. Under this percentage of correct
// answers (quiz, « Chrono examen », « Examen de test ») or of cards marked
// « Acquis » (flashcards), the end screen drops the celebration and shows one
// of the phrases below instead: a burst of confetti on a 20 % would ring
// hollow, and a plain number with nothing around it reads as a verdict.

/** Below this percentage (strictly), a result is « low ». */
export const LOW_SCORE_THRESHOLD = 50;

export const isLowScore = (percent: number): boolean =>
  Number.isFinite(percent) && percent < LOW_SCORE_THRESHOLD;

/**
 * Said after a low score, in the language of `messages` (French by default).
 * Same voice as the toasts: tutoiement, no agreement with the learner's
 * gender, warm without talking down. Each one stands alone (no count); the
 * screen adds a concrete next step under it.
 */
export const encouragementPhrases = (messages: Messages = MESSAGES.fr): readonly string[] =>
  Object.values(messages.motivation.encouragements);

/** The encouragements in French. A component uses `encouragementPhrases`. */
export const ENCOURAGEMENT_PHRASES: readonly string[] = encouragementPhrases();

/**
 * A phrase of encouragement for a result of `percent`, or null when the
 * result is not low (it gets the reward headline and the confetti instead).
 * `random` is injectable for tests and returns a number in [0, 1), like
 * Math.random; a screen passes a value it drew once, so the phrase does not
 * change while it is shown. In the language of `messages` (French by default).
 */
export const encouragementFor = (
  percent: number,
  random: () => number = Math.random,
  messages: Messages = MESSAGES.fr
): string | null => {
  if (!isLowScore(percent)) {
    return null;
  }
  const pool = encouragementPhrases(messages);
  const pick = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[pick];
};
