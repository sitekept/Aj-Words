// Multiple-choice option building: which distractors a choice question shows,
// and whether a list can support choice questions at all.
//
// Two things make this non-trivial enough to live outside the component:
//
// 1. Distinct answers, not distinct cards. Two cards can carry the same answer
//    on the graded side — real cases ship in the bundled data ("Ou" and
//    "Habiter" each appear twice in Mots Darija, "קשר" twice in יחידה 2). A
//    distractor equal to the correct answer must be dropped *before* the draw,
//    otherwise deduping at the end silently yields a 3-option question.
// 2. Plausible distractors. Drawing at random makes the odd one out obvious
//    (a Hebrew word among three English ones, a 3-letter word among three
//    long sentences). Candidates are ranked by similarity to the correct
//    answer first.
//
// Comparisons run on the folded form from lib/answer-matching (accents, niqqud
// and quotes ignored), so two options can never differ by something the answer
// checker itself would treat as identical.
//
// Two kinds of card share a list and are kept apart here:
//
// - Ordinary cards are graded on the side the direction picks, and draw their
//   distractors from other ordinary cards only: a gap-fill sentence offered as
//   a "translation" would be the obvious odd one out.
// - Gap-fill ("cloze") cards always grade `word` (the missing word), whatever
//   the direction, and draw their distractors from other cards' `word` —
//   other cloze answers first, then the rest of the list. `word` is the same
//   side, and so the same language, on every card of a list.
//
// Candidates sharing a logical-relation tag with the target
// (lib/relation-tags.ts) are drawn last: same-relation connectors are
// near-synonyms, so they would show two correct answers.
//
// Authored options. A card carrying at least three distinct hand-written
// `distractors` (other than its answer) is asked like the real exam asks it:
// `word` plus three of its own distractors, nothing drawn from other cards,
// always graded on `word`. A cloze card with authored options keeps its gap-fill
// display. A non-cloze card with authored options is a **restatement** card —
// `translation` is the original sentence, `word` the sentence that keeps its
// meaning — and is choice-only: typing a sentence is not the exercise. The card
// shape, not the list's `section`, is what makes a card a restatement card
// (isRestatementItem), so the rule holds for retries, resumed sessions and
// lists without a section alike. Restatement cards are never drawn as
// distractors for other cards: their answers are whole sentences.
//
// Rich answers. A graded side carrying inline markup (lib/rich-text.ts: `$…$`
// maths, `` `…` `` code) cannot fairly be typed — nobody types LaTeX — so such
// a question is choice-only too (answerRequiresChoice). Its distractors are
// drawn among other marked-up answers first (formulas against formulas), and
// a plain answer draws plain distractors first, so the odd one out is never
// given away by its typography.

// Relative + explicit extension: this module is pulled in by `node --test`,
// whose ESM resolver handles neither the "@/" alias nor extensionless paths.
// Type-only imports are erased before Node sees them, so they may still use "@/".
import { foldAnswer, getAcceptedAnswers, levenshtein } from "./answer-matching.ts";
import { isClozeText } from "./cloze.ts";
import { hasFigure, hasRichMarkup, hasTAccount } from "./rich-text.ts";
import { sharesRelationTag } from "./relation-tags.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";
import type { Locale } from "./locale.ts";
import type { QuizDirection, VocabularyItem } from "@/types/vocabulary";

export const CHOICE_OPTION_COUNT = 4;
const DISTRACTOR_COUNT = CHOICE_OPTION_COUNT - 1;

// Rank by similarity, then draw from a pool wider than we need: the three
// distractors stay plausible without being identical on every re-run of the
// same card.
const CANDIDATE_POOL_SIZE = 8;

export const shuffle = <T,>(values: T[]): T[] => {
  const next = [...values];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
  }
  return next;
};

/** The side of the card the answer is graded against. */
export const answerFor = (
  item: Pick<VocabularyItem, "word" | "translation">,
  direction: QuizDirection
): string => (direction === "reverse" ? item.word : item.translation);

const scriptOf = (value: string): string => {
  for (const char of value) {
    if (/\p{Script=Hebrew}/u.test(char)) {
      return "hebrew";
    }
    if (/\p{Script=Arabic}/u.test(char)) {
      return "arabic";
    }
    if (/\p{Script=Latin}/u.test(char)) {
      return "latin";
    }
  }
  return "other";
};

/**
 * How plausible `candidate` is as a distractor for `target`, in [0, 1].
 * Blends edit distance, length proximity, shared prefix and script match —
 * the four cues that make a wrong option worth reading rather than obviously
 * discardable. Higher is more similar.
 */
export const similarityScore = (target: string, candidate: string): number => {
  const foldedTarget = foldAnswer(target);
  const foldedCandidate = foldAnswer(candidate);
  if (!foldedTarget || !foldedCandidate) {
    return 0;
  }

  const targetChars = Array.from(foldedTarget);
  const candidateChars = Array.from(foldedCandidate);
  const maxLength = Math.max(targetChars.length, candidateChars.length);

  const editSimilarity =
    1 - levenshtein(foldedTarget, foldedCandidate) / maxLength;
  const lengthSimilarity =
    1 - Math.abs(targetChars.length - candidateChars.length) / maxLength;

  let prefix = 0;
  while (
    prefix < targetChars.length &&
    prefix < candidateChars.length &&
    targetChars[prefix] === candidateChars[prefix]
  ) {
    prefix += 1;
  }
  const prefixSimilarity = prefix / maxLength;
  const scriptSimilarity =
    scriptOf(foldedTarget) === scriptOf(foldedCandidate) ? 1 : 0;

  return (
    editSimilarity * 0.4 +
    lengthSimilarity * 0.25 +
    prefixSimilarity * 0.2 +
    scriptSimilarity * 0.15
  );
};

/** Gap-fill card: its `translation` holds a sentence with a blank. */
export const isClozeItem = (item: Pick<VocabularyItem, "translation">): boolean =>
  isClozeText(item.translation);

/**
 * The card's usable hand-written distractors: trimmed, non-empty, distinct and
 * never equal to the answer (`word`), all compared folded like the answer
 * checker compares. First spelling wins.
 */
export const authoredDistractors = (
  item: Pick<VocabularyItem, "word" | "distractors">
): string[] => {
  if (!item.distractors?.length) {
    return [];
  }

  const seen = new Set<string>([optionKey(item.word)]);
  const kept: string[] = [];
  for (const raw of item.distractors) {
    const value = typeof raw === "string" ? raw.trim() : "";
    const key = value ? optionKey(value) : "";
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    kept.push(value);
  }
  return kept;
};

/** The options of a « true or false » exam question, always shown in this order. */
export const VERDICT_OPTIONS: Record<Locale, readonly string[]> = {
  fr: ["Vrai", "Faux", "On ne peut pas savoir"],
  he: ["נכון", "לא נכון", "לא ניתן לדעת"]
};

/** A question whose options are exactly the three verdicts of one language. */
export const isVerdictItem = (item: Pick<VocabularyItem, "word" | "distractors">): boolean => {
  const options = [item.word, ...(item.distractors ?? [])];
  return Object.values(VERDICT_OPTIONS).some(
    (verdicts) =>
      options.length === verdicts.length && verdicts.every((verdict) => options.includes(verdict))
  );
};

/**
 * Whether the card carries enough hand-written distractors to fill a question:
 * three, or the two other verdicts of a « true or false » exam question.
 */
export const hasAuthoredOptions = (
  item: Pick<VocabularyItem, "word" | "distractors">
): boolean => authoredDistractors(item).length >= DISTRACTOR_COUNT || isVerdictItem(item);

/**
 * Restatement card: a non-cloze card with authored options. Always asked
 * `translation` -> `word`, and always as multiple choice.
 */
export const isRestatementItem = (
  item: Pick<VocabularyItem, "word" | "translation" | "distractors">
): boolean => !isClozeItem(item) && hasAuthoredOptions(item);

/**
 * What an authored-choice card asks, for its labels only (the mechanics —
 * choice-only, `translation` -> `word`, its own options — are the same for
 * all): an exam list's restatement, or a course card whose hand-written traps
 * are journal entries (`ח: … / ז: …`), T-accounts (`[[T:…]]`), an order
 * (`A ← B ← C`, or `→` in a left-to-right text) or any other answer. Decided from the answer, and from the
 * list only to tell a restatement (exam lists, « restatement » sections) from
 * a course question.
 */
export type AuthoredChoiceKind = "restatement" | "entry" | "taccount" | "order" | "answer";

export const authoredChoiceKind = (
  answer: string,
  list?: { exam?: unknown; section?: unknown }
): AuthoredChoiceKind => {
  // An exam list (its mock exams too) or a restatement section: always a
  // restatement, whatever the sentence looks like.
  if (!list || list.exam || list.section === "restatement") return "restatement";
  const value = answer.trim();
  if (hasTAccount(value)) return "taccount";
  if (/^ח[:׳']/.test(value)) return "entry";
  if (/ [←→] /.test(value)) return "order";
  return "answer";
};

const AUTHORED_CHOICE_KINDS: readonly AuthoredChoiceKind[] = [
  "restatement",
  "entry",
  "taccount",
  "order",
  "answer"
];

/**
 * The quiz eyebrow of an authored-choice question, in the language of
 * `messages` (French by default).
 */
export const authoredChoiceEyebrow = (
  kind: AuthoredChoiceKind,
  messages: Messages = MESSAGES.fr
): string => messages.quizOptions.eyebrows[kind];

/**
 * Flashcard face labels (front, back) of an authored-choice card, in the
 * language of `messages` (French by default).
 */
export const authoredChoiceFaces = (
  kind: AuthoredChoiceKind,
  messages: Messages = MESSAGES.fr
): [string, string] => {
  const { front, back } = messages.quizOptions.faces[kind];
  return [front, back];
};

/** The eyebrows in French. A component uses `authoredChoiceEyebrow`. */
export const AUTHORED_CHOICE_EYEBROWS = Object.fromEntries(
  AUTHORED_CHOICE_KINDS.map((kind) => [kind, authoredChoiceEyebrow(kind)])
) as Record<AuthoredChoiceKind, string>;

/** The face labels in French. A component uses `authoredChoiceFaces`. */
export const AUTHORED_CHOICE_FACES = Object.fromEntries(
  AUTHORED_CHOICE_KINDS.map((kind) => [kind, authoredChoiceFaces(kind)])
) as Record<AuthoredChoiceKind, [string, string]>;

/**
 * Whether options saved with a session may still be shown for this card. For
 * a card with authored options they must all come from its own set (`word`
 * plus its usable distractors): a distractor edited or removed in the bundle
 * since the session was saved must not linger. Other cards accept any saved
 * options (their distractors are drawn from the list, which may change).
 * Whether the answer is among them is the caller's other check.
 */
export const savedOptionsMatchCard = (
  item: Pick<VocabularyItem, "word" | "distractors">,
  options: readonly string[]
): boolean => {
  if (!hasAuthoredOptions(item)) {
    return true;
  }
  const allowed = new Set([item.word, ...authoredDistractors(item)]);
  return options.every((option) => allowed.has(option));
};

/** What an option looks like: a drawing, a formula or code, or plain words. */
const markupKind = (value: string): "figure" | "rich" | "plain" =>
  hasFigure(value) ? "figure" : hasRichMarkup(value) ? "rich" : "plain";

/**
 * The key two options are compared by. Plain answers fold (case, accents,
 * quotes), like the answer checker. A formula or code must not: `$\Sigma$` and
 * `$\sigma$`, `$X$` and `$x$` are different answers, and folding drops the
 * backticks of code. Those compare on their source, whitespace collapsed.
 */
const optionKey = (value: string): string =>
  hasRichMarkup(value) ? `rich:${value.trim().replace(/\s+/g, " ")}` : foldAnswer(value);

/** Ordinary card: neither gap-fill nor restatement; follows the direction. */
const isOrdinaryItem = (item: VocabularyItem): boolean =>
  !isClozeItem(item) && !isRestatementItem(item);

const countDistinct = (values: string[]): number => {
  const seen = new Set<string>();
  for (const value of values) {
    const key = optionKey(value);
    if (key) {
      seen.add(key);
    }
  }
  return seen.size;
};

/** Distinct answers available on the graded side, compared folded. */
export const countDistinctAnswers = (
  items: VocabularyItem[],
  direction: QuizDirection
): number => countDistinct(items.map((item) => answerFor(item, direction)));

/**
 * Whether choice questions are possible for this list's ordinary (non-cloze)
 * cards *in this direction*. Counting items would over-promise: four cards
 * sharing three translations cannot fill four distinct options. Cloze cards
 * are left out on purpose — they are never distractors for ordinary cards, so
 * counting them would promise options buildOptions cannot draw.
 */
export const canUseChoice = (
  items: VocabularyItem[],
  direction: QuizDirection
): boolean =>
  countDistinctAnswers(items.filter(isOrdinaryItem), direction) >=
  CHOICE_OPTION_COUNT;

/**
 * Whether gap-fill cards can be asked as multiple choice: four distinct `word`
 * answers across the whole list. All cards count, not only the cloze ones —
 * `word` is the same side on every card, so any card's word is a fair
 * distractor, and a list with a handful of sentences among its vocabulary
 * still gets the exam's multiple-choice format.
 */
export const canUseClozeChoice = (items: VocabularyItem[]): boolean =>
  countDistinct(
    items.filter((item) => !isRestatementItem(item)).map((item) => item.word)
  ) >= CHOICE_OPTION_COUNT;

/**
 * Whether this card can be asked as a choice question within this list. A card
 * with authored options always can, whatever the size of its list.
 */
export const supportsChoice = (
  item: VocabularyItem,
  items: VocabularyItem[],
  direction: QuizDirection
): boolean =>
  hasAuthoredOptions(item) ||
  (isClozeItem(item) ? canUseClozeChoice(items) : canUseChoice(items, direction));

/** Whether at least one card of the list can be asked as a choice question. */
export const listSupportsChoice = (
  items: VocabularyItem[],
  direction: QuizDirection
): boolean =>
  canUseChoice(items, direction) ||
  (items.some(isClozeItem) && canUseClozeChoice(items)) ||
  items.some(hasAuthoredOptions);

/**
 * What the card is graded against: `word` for gap-fill cards and cards with
 * authored options, the direction's side otherwise.
 */
export const gradedAnswerFor = (
  item: VocabularyItem,
  direction: QuizDirection
): string =>
  isClozeItem(item) || hasAuthoredOptions(item)
    ? item.word
    : answerFor(item, direction);

/**
 * Whether the question this card makes in this direction must be multiple
 * choice: a restatement card always, and any card whose graded answer carries
 * maths or code markup (« Coût marginal » → `$MC(X) = …$`). The other
 * direction of the same card, graded on a plain word, stays writable.
 * Choice-only still needs choice to be possible (supportsChoice): QuizRunner
 * falls back to its usual question type otherwise.
 */
export const answerRequiresChoice = (
  item: VocabularyItem,
  direction: QuizDirection
): boolean =>
  isRestatementItem(item) || hasRichMarkup(gradedAnswerFor(item, direction));

/**
 * Up to `count` distractors for `correct`, drawn tier by tier: a later tier is
 * only reached when the earlier ones run out. Within a tier, candidates are
 * ranked by similarity and drawn from the top CANDIDATE_POOL_SIZE.
 */
const drawDistractors = (
  correct: string,
  tiers: string[][],
  count: number,
  shuffleFn: <T>(values: T[]) => T[]
): string[] => {
  const distractors: string[] = [];

  for (const tier of tiers) {
    if (distractors.length >= count) {
      break;
    }

    const pool = tier
      .map((value) => ({ value, score: similarityScore(correct, value) }))
      // localeCompare breaks score ties deterministically, so the pool itself
      // never depends on the incoming item order.
      .sort((first, second) =>
        second.score !== first.score
          ? second.score - first.score
          : first.value.localeCompare(second.value)
      )
      .slice(0, CANDIDATE_POOL_SIZE)
      .map((entry) => entry.value);

    distractors.push(...shuffleFn(pool).slice(0, count - distractors.length));
  }

  return distractors;
};

/**
 * The options for one choice question, already shuffled. Always contains the
 * correct answer, and holds CHOICE_OPTION_COUNT distinct entries whenever
 * `supportsChoice` is true for the card (fewer only when it genuinely can't).
 *
 * Every eligible candidate lands in exactly one tier, so demoting one (a
 * shared relation tag, a non-cloze word for a cloze card) never removes it:
 * the four-option guarantee of canUseChoice / canUseClozeChoice holds.
 *
 * `shuffleFn` is injectable so tests can pin the ordering.
 */
export const buildOptions = (
  item: VocabularyItem,
  items: VocabularyItem[],
  direction: QuizDirection,
  shuffleFn: <T>(values: T[]) => T[] = shuffle
): string[] => {
  // Hand-written options replace drawn ones: the answer plus three of the
  // card's own distractors (a fresh three each time when it has more).
  const authored = authoredDistractors(item);
  if (authored.length >= DISTRACTOR_COUNT) {
    return shuffleFn([item.word, ...shuffleFn(authored).slice(0, DISTRACTOR_COUNT)]);
  }

  const cloze = isClozeItem(item);
  const correct = gradedAnswerFor(item, direction);
  const correctKey = optionKey(correct);
  const correctIsRich = hasRichMarkup(correct);
  const correctKind = markupKind(correct);
  // Every synonym the answer accepts ("caractéristique, trait" accepts
  // "caractéristique"): a candidate sharing one would be a second right option.
  // Not for formulas or code, where `,` `;` `/` are part of the answer
  // (`$f(x,y)$`, `$a/b$`): splitting them would reject same-family formulas.
  const correctSynonyms = correctIsRich
    ? new Set<string>()
    : new Set(getAcceptedAnswers(correct).map(foldAnswer));

  // Seeded with the correct answer so an equal-but-different-card candidate is
  // rejected here, not silently absorbed by a dedupe after the draw. A value
  // reachable from several cards keeps its best (lowest) tier.
  const best = new Map<string, { value: string; tier: number }>();

  for (const candidate of items) {
    // A restatement answer is a whole sentence: never a fair distractor.
    if (candidate.id === item.id || isRestatementItem(candidate)) {
      continue;
    }

    const candidateIsCloze = isClozeItem(candidate);
    if (!cloze && candidateIsCloze) {
      continue;
    }

    const value = cloze ? candidate.word : answerFor(candidate, direction);
    const key = value.trim() ? optionKey(value) : "";
    if (
      !key ||
      key === correctKey ||
      (!correctIsRich &&
        !hasRichMarkup(value) &&
        getAcceptedAnswers(value).some((synonym) => correctSynonyms.has(foldAnswer(synonym))))
    ) {
      continue;
    }

    // 0: preferred. +1: a plain word offered for a gap-fill sentence.
    // +2: another kind of content (a formula among words, a word among
    // formulas, a formula among drawings: the odd one out at a glance).
    // +4: same logical relation, i.e. probably also correct.
    const tier =
      (sharesRelationTag(item, candidate) ? 4 : 0) +
      (markupKind(value) !== correctKind ? 2 : 0) +
      (cloze && !candidateIsCloze ? 1 : 0);
    const previous = best.get(key);
    if (!previous || tier < previous.tier) {
      best.set(key, { value: previous?.value ?? value, tier });
    }
  }

  const tiers: string[][] = Array.from({ length: 8 }, () => []);
  for (const { value, tier } of best.values()) {
    tiers[tier].push(value);
  }

  const distractors = drawDistractors(correct, tiers, DISTRACTOR_COUNT, shuffleFn);

  return shuffleFn([correct, ...distractors]);
};
