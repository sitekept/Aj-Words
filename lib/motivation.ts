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

/** A toast every this many words. */
export const MOTIVATION_STEP = 10;

/** `{n}` is replaced by the count. */
export const MOTIVATION_PHRASES: readonly string[] = [
  "{n} mots déjà, tu avances bien !",
  "{n} mots au compteur, belle régularité !",
  "Bravo, {n} mots travaillés !",
  "Chaque mot compte, et tu en as déjà {n}.",
  "{n} mots de plus pour le jour J !",
  "{n} mots : tu construis du solide.",
  "Tu tiens le rythme, ne lâche rien !",
  "Petit à petit, ton vocabulaire grandit.",
  "Tes efforts paient, continue comme ça !",
  "Mot après mot, l’examen se prépare !",
  "Belle série ! Ta mémoire te dira merci.",
  "Garde cette énergie, tu progresses !",
  "Quelle constance, bravo !",
  "Ça rentre ! Continue sur ta lancée.",
  "Encore un palier franchi, bravo !"
];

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
 * tests and returns a number in [0, 1), like Math.random.
 */
export const motivationFor = (
  count: number,
  previous?: string | null,
  random: () => number = Math.random
): string | null => {
  if (!Number.isInteger(count) || count <= 0 || count % MOTIVATION_STEP !== 0) {
    return null;
  }

  const candidates = previous
    ? MOTIVATION_PHRASES.filter((template) => !isFromTemplate(template, previous))
    : MOTIVATION_PHRASES;
  const pool = candidates.length ? candidates : MOTIVATION_PHRASES;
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
 * Said after a low score. Same voice as the toasts: tutoiement, no agreement
 * with the learner's gender, warm without talking down. Each one stands alone
 * (no count); the screen adds a concrete next step under it.
 */
export const ENCOURAGEMENT_PHRASES: readonly string[] = [
  "Pas de panique : chaque erreur t’apprend un mot.",
  "Le plus dur, c’est de commencer — et tu l’as fait.",
  "Refais une série demain, tu verras la différence.",
  "Tes erreurs d’aujourd’hui sont tes révisions de demain.",
  "Un mot raté puis corrigé se retient souvent mieux.",
  "Ce score n’est qu’un point de départ.",
  "Tu sais maintenant exactement quoi travailler.",
  "La régularité compte plus que le score du jour.",
  "Chaque série te rapproche du jour J, même celle-ci.",
  "Tout le monde commence par se tromper : continue."
];

/**
 * A phrase of encouragement for a result of `percent`, or null when the
 * result is not low (it gets the reward headline and the confetti instead).
 * `random` is injectable for tests and returns a number in [0, 1), like
 * Math.random; a screen passes a value it drew once, so the phrase does not
 * change while it is shown.
 */
export const encouragementFor = (
  percent: number,
  random: () => number = Math.random
): string | null => {
  if (!isLowScore(percent)) {
    return null;
  }
  const pool = ENCOURAGEMENT_PHRASES;
  const pick = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[pick];
};
