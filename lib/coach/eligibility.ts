// After a wrong answer, does « Demander au coach » exist, and who answers it?
// Pure. Three outcomes:
//
// - none: nothing useful or safe to say, so no button;
// - meaning: the answer given is another card's answer, so the app shows that
//   card's own pair. Exact, immediate, offline, no account. The button is
//   there too: these are most of the mistakes in vocabulary;
// - ai: something to compare that only a model can put into words.

import { checkAnswer, diffTypedAnswer, foldAnswer } from "../answer-matching.ts";
import {
  gradedAnswerFor,
  hasAuthoredOptions,
  isClozeItem,
  isRestatementItem
} from "../quiz-options.ts";
import {
  hasFigure,
  hasRichMarkup,
  hasTAccount,
  parseRichText,
  withoutRichSegments
} from "../rich-text.ts";
import { buildCoachRequest, type CoachRequest, type RequestRefusal } from "./prompt.ts";
import type { Locale } from "../locale.ts";
import type {
  QuizAttempt,
  QuizDirection,
  QuizMode,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";

export type NoCoachReason =
  | "correct"
  | "exam"
  | "dont-know"
  | "drawing"
  | "note"
  | "typo"
  | "nothing-to-compare"
  | RequestRefusal;

/** « previously : auparavant »: both sides as written on the card, markup included. */
export interface CoachMeaning {
  cardId: string;
  term: string;
  meaning: string;
}

/** What the button « Demander au coach » would send. */
export interface CoachQuestion {
  kind: "ai";
  request: CoachRequest;
  typed: boolean;
}

export type CoachDecision =
  | { kind: "none"; reason: NoCoachReason }
  /** `ask`: the meaning is said at once, and the coach can still say more. */
  | { kind: "meaning"; meanings: CoachMeaning[]; ask: CoachQuestion | null }
  | CoachQuestion;

export interface CoachInput {
  item: VocabularyItem;
  /** The card's own list, not the virtual list of a daily session. */
  list: Pick<WordList, "items" | "exam" | "section">;
  attempt: Pick<
    QuizAttempt,
    "prompt" | "correctAnswer" | "userAnswer" | "questionType" | "isCorrect" | "dontKnow"
  >;
  direction: QuizDirection;
  mode: QuizMode;
  locale: Locale;
}

/** A word shared by more cards than this has no single meaning to show. */
const MAX_MEANINGS = 2;
/** Past this, the « term » of a course card is a question, not a term. */
const MAX_TERM_WORDS = 6;

const isDrawing = (text: string): boolean => hasFigure(text) || hasTAccount(text);

/** A formula compares on its source: folding would merge `$X$` and `$x$`. */
const answerKey = (value: string): string =>
  hasRichMarkup(value) ? `rich:${value.replace(/\s+/g, "")}` : foldAnswer(value);

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `needle` as whole words in `text`; « 1 » is not in « 1,5 ». Both folded. */
const holdsWords = (text: string, needle: string): boolean =>
  new RegExp(
    `(?<![\\p{L}\\p{N}]|\\p{N}[.,])${escapeRegExp(needle)}(?![\\p{L}\\p{N}]|[.,]\\p{N})`,
    "u"
  ).test(text);

const markupOf = (text: string): string[] =>
  parseRichText(text)
    .filter((segment) => segment.kind === "math" || segment.kind === "code")
    .map((segment) => segment.value.replace(/\s+/g, ""));

/**
 * Whether the note, already on screen, talks about the answer given. Course
 * notes do it as « · 12 oublie le carré · »: a part that opens with it. One
 * merely containing it counts too, unless the question or the right answer
 * contains it as well (the note is then about them), or it is a bare number,
 * which a worked calculation can hold by chance.
 */
export const noteDiscusses = (
  note: string | undefined,
  answer: string,
  question: string,
  correct: string
): boolean => {
  if (!note?.trim()) return false;

  if (hasRichMarkup(answer)) {
    const formulas = markupOf(answer);
    const elsewhere = [...markupOf(question), ...markupOf(correct)].join(" ");
    return markupOf(note).some((formula) =>
      formulas.some((mine) => mine.length > 2 && formula.includes(mine) && !elsewhere.includes(mine))
    );
  }

  const needle = foldAnswer(answer);
  if (!needle) return false;
  const parts = withoutRichSegments(note).split(/\s[·—]\s|;\s|\.\s/u).map(foldAnswer);
  const opens = parts.some(
    (part) => part.startsWith(needle) && holdsWords(part.slice(0, needle.length + 2), needle)
  );
  if (opens) return true;
  if (!/\p{L}/u.test(needle)) {
    // « le centile, c'est 1 % »: folding drops the apostrophe.
    return parts.some((part) => holdsWords(part, `cest ${needle}`));
  }
  return (
    parts.some((part) => holdsWords(part, needle)) &&
    !holdsWords(foldAnswer(question), needle) &&
    !holdsWords(foldAnswer(correct), needle)
  );
};

/**
 * What a gap-fill card's word means. The card itself only has a sentence; the
 * exam lists open their note with the meaning, « fr. : environ · héb. : בערך —
 * … » in French, « נדיר, מועט — … » in Hebrew. Any other note: unknown.
 */
const clozeMeaning = (item: VocabularyItem, list: CoachInput["list"]): string | null => {
  if (!list.exam || list.section !== "completion") return null;
  const [head, ...rest] = (item.note ?? "").split(" — ");
  if (!rest.length) return null;
  const french = head.match(/^fr\.\s*:\s*([^·]+)/u);
  if (french) return french[1].trim();
  return /^\p{Script=Hebrew}/u.test(head) ? head.trim() : null;
};

/** What a card says about its own answer, or null when that is no meaning. */
const meaningOf = (card: VocabularyItem, list: CoachInput["list"]): CoachMeaning | null => {
  if (isClozeItem(card)) {
    const meaning = clozeMeaning(card, list);
    return meaning ? { cardId: card.id, term: card.word, meaning } : null;
  }
  if (hasAuthoredOptions(card)) {
    // A course card: `translation` is a term or a whole question. « עקומת
    // התמורה : Les combinaisons… » explains; « Nouvelle variance ? : 12 » does not.
    const term = card.translation.trim();
    const isTerm = !/[?؟:\d…]/u.test(term) && term.split(/\s+/).length <= MAX_TERM_WORDS;
    const isSentence = /\p{L}{3,}/u.test(withoutRichSegments(card.word));
    return isTerm && isSentence && !isRestatement(card, list)
      ? { cardId: card.id, term, meaning: card.word }
      : null;
  }
  return { cardId: card.id, term: card.word, meaning: card.translation };
};

const isRestatement = (card: VocabularyItem, list: CoachInput["list"]): boolean =>
  isRestatementItem(card) && Boolean(list.exam || list.section === "restatement");

/** The other cards of the list whose answer is what the student gave. */
const cardsAnswering = ({ item, list, attempt, direction }: CoachInput): VocabularyItem[] => {
  const typed = attempt.questionType === "written";
  const given = answerKey(attempt.userAnswer);
  return list.items.filter((card) => {
    if (card.id === item.id) return false;
    const answer = gradedAnswerFor(card, direction);
    if (answerKey(answer) === given) return true;
    // Typed: one synonym of the other card is enough, as the checker accepts it.
    return (
      typed && !hasRichMarkup(answer) && checkAnswer(attempt.userAnswer, answer).verdict === "correct"
    );
  });
};

const findMeanings = (input: CoachInput): CoachMeaning[] => {
  const cards = cardsAnswering(input);
  const meanings = cards.map((card) => meaningOf(card, input.list));
  // One card with nothing to say, or too many: the pair would be a half-truth.
  if (meanings.length > MAX_MEANINGS || meanings.some((meaning) => !meaning)) return [];
  return meanings as CoachMeaning[];
};

/**
 * One character away (« àcause de » included), or slips inside the words only:
 * no word wrong, missing or extra. Same alternatives and tags as QuizRunner's
 * verdict.
 */
const isTypo = ({ item, attempt, direction }: CoachInput): boolean => {
  const cloze = isClozeItem(item);
  const alternatives = direction === "forward" && !cloze ? item.altAnswers : undefined;
  const options = cloze ? undefined : { tags: item.tags };
  const { userAnswer, correctAnswer } = attempt;
  if (checkAnswer(userAnswer, correctAnswer, alternatives, options).distance <= 1) return true;
  const words = diffTypedAnswer(userAnswer, correctAnswer, alternatives, options);
  return words.length > 0 && words.every(({ kind }) => kind === "match" || kind === "misspelled");
};

const none = (reason: NoCoachReason): CoachDecision => ({ kind: "none", reason });

export const coachDecision = (input: CoachInput): CoachDecision => {
  const { item, attempt, mode, locale } = input;
  const { prompt, correctAnswer, userAnswer } = attempt;
  const typed = attempt.questionType === "written";

  if (attempt.isCorrect) return none("correct");
  if (mode === "exam") return none("exam");
  if (attempt.dontKnow || !userAnswer.trim()) return none("dont-know");
  if (isDrawing(userAnswer) || isDrawing(correctAnswer)) return none("drawing");
  if (noteDiscusses(item.note, userAnswer, prompt, correctAnswer)) return none("note");

  // Before the typo rule: « עם » for « אם » is one letter away and still
  // another word of the list, which its own card explains.
  const meanings = findMeanings(input);
  const built = buildCoachRequest({
    question: prompt,
    correct: correctAnswer,
    answer: userAnswer,
    note: item.note,
    locale
  });
  const question: CoachQuestion | null = built.ok
    ? { kind: "ai", request: built.request, typed }
    : null;
  if (meanings.length) return { kind: "meaning", meanings, ask: question };

  if (typed) {
    if (isTypo(input)) return none("typo");
    const given = foldAnswer(userAnswer);
    // « ? », a single letter, or the question copied back.
    if (!/\p{L}.*\p{L}|\p{N}/u.test(given) || given === foldAnswer(prompt)) {
      return none("nothing-to-compare");
    }
  }

  return question ?? none(built.ok ? "nothing-to-compare" : built.reason);
};
