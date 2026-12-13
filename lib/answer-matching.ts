// Strict answer matching for written quiz questions. Folding forgives only
// what is not spelling: case, accents/niqqud, quotes (חו"ל), whitespace, edge
// punctuation and Hebrew final letters. Synonym alternatives ("בטן, כרס"),
// optional parentheticals and altAnswers are accepted variants. Anything else,
// a one-letter typo included, is incorrect, and diffWords explains the miss
// word by word.

import { parseRichText } from "./rich-text.ts";

export type AnswerVerdict = "correct" | "incorrect";

export interface AnswerCheckResult {
  verdict: AnswerVerdict;
  matchedAnswer: string;
  distance: number;
}

export interface DiffSegment {
  char: string;
  kind: "match" | "wrong" | "missing" | "extra";
}

// One entry per word of the alignment, in reading order. `user` is the word as
// typed, `expected` the word as written on the card (raw display forms).
// - match: same word once folded.
// - misspelled: paired with a close word (see isSimilarWord); `chars` is the
//   character diff of the two, as diffAnswer renders it.
// - wrong: paired with a word that is not close: another word entirely.
// - missing: an expected word the user left out.
// - extra: a typed word with no counterpart in the expected answer.
export type WordDiff =
  | { kind: "match"; user: string; expected: string }
  | { kind: "misspelled"; user: string; expected: string; chars: DiffSegment[] }
  | { kind: "wrong"; user: string; expected: string }
  | { kind: "missing"; expected: string }
  | { kind: "extra"; user: string };

// Straight/curly quotes plus Hebrew geresh (U+05F3) and gershayim (U+05F4).
// Stripped anywhere in the string: Hebrew abbreviations embed them mid-word.
const QUOTE_CHARS = new Set([
  '"',
  "'",
  "`",
  "´",
  "‘",
  "’",
  "“",
  "”",
  "׳",
  "״"
]);

// Hebrew final (sofit) letters -> regular forms: ך→כ, ם→מ, ן→נ, ף→פ, ץ→צ.
const HEBREW_FINAL_FOLD: Record<string, string> = {
  "ך": "כ",
  "ם": "מ",
  "ן": "נ",
  "ף": "פ",
  "ץ": "צ"
};

// Terminal punctuation is only stripped at the edges of the folded string.
const TERMINAL_PUNCTUATION = new Set([".", "!", "?", "…", ",", ";", ":"]);

const PARENTHETICAL = /\([^()]*\)/g;

// A list of synonyms ("capacité, aptitude", "contrairement à, à la différence
// de") has short pieces; a definition ("Bien normal : le revenu monte, la
// demande monte") has a long one, and splitting it would accept any fragment
// of the sentence. So `,` and `;` separate synonyms only when every piece has
// at most this many words, and no top-level `:` makes the text a definition.
const MAX_SYNONYM_WORDS = 4;
// `/` separates written variants of a term ("עיקרון הכפל / עקרון הכפל", a
// name and its acronym), which run longer; a date inside a sentence ("créé
// en 4/97") leaves a long piece and is not split.
const MAX_VARIANT_WORDS = 8;

const wordCount = (text: string): number =>
  text.replace(PARENTHETICAL, " ").trim().split(/\s+/).filter(Boolean).length;

// Splits on the separators outside parentheses and outside markup only —
// math, code, drawings and T-accounts as `parseRichText` reads them, so a lone
// « 10 $ » stays prose —, so "(nombres, textes)" never yields "textes" on its
// own and "$Cov(X,Y)$" stays whole; a `/` between two digits is a date or a
// fraction ("4/97", "1/2"), not a separator. Empty pieces are dropped.
const DIGIT = /\d/;
const splitTopLevel = (text: string, separators: string): string[] => {
  const markup = parseRichText(text).filter((segment) => segment.kind !== "text");
  const inMarkup = (index: number) =>
    markup.some((segment) => index >= segment.start && index < segment.end);
  const pieces: string[] = [];
  let depth = 0;
  let current = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inMarkup(index)) {
      current += char;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") depth = Math.max(0, depth - 1);
    const numeric =
      char === "/" && DIGIT.test(text[index - 1] ?? "") && DIGIT.test(text[index + 1] ?? "");
    if (depth === 0 && separators.includes(char) && !numeric) {
      pieces.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  pieces.push(current);
  return pieces.filter((piece) => piece.trim());
};

const splitWhenShort = (text: string, separators: string, maxWords: number): string[] => {
  const pieces = splitTopLevel(text, separators);
  if (pieces.length < 2) return [text];
  return pieces.every((piece) => wordCount(piece) <= maxWords) ? pieces : [text];
};

const hasTopLevelColon = (text: string): boolean => splitTopLevel(text, ":").length > 1;

/** The synonyms or variants a target lists, or the target alone when it is one answer (a sentence). */
export const synonymSegments = (text: string): string[] =>
  splitWhenShort(text, "/", MAX_VARIANT_WORDS).flatMap((variant) =>
    hasTopLevelColon(variant) ? [variant] : splitWhenShort(variant, ",;", MAX_SYNONYM_WORDS)
  );

interface FoldedChar {
  folded: string;
  raw: string;
  // Code-point index of `raw` in the source string, so a word can be sliced
  // back out of it with its quotes and combining marks intact.
  index: number;
}

// Per-code-point fold that remembers the original character, so diffAnswer can
// align on folded text but render the raw (accented, quoted) characters.
const foldChars = (value: string): FoldedChar[] => {
  const out: FoldedChar[] = [];
  const points = Array.from(value);

  for (let index = 0; index < points.length; index += 1) {
    const raw = points[index];
    if (QUOTE_CHARS.has(raw)) {
      continue;
    }

    // NFD then drop combining marks: French accents and Hebrew niqqud. Hebrew
    // final letters are folded to their regular forms in the same step, so a
    // typed answer matches whichever form the keyboard or the card used — and
    // so is every dash (the Hebrew maqaf ־, en/em dashes) to a hyphen:
    // « א־סימטרית » typed on a Hebrew keyboard matches « א-סימטרית ».
    const base = raw
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[ךםןףץ]/gu, (letter) => HEBREW_FINAL_FOLD[letter])
      .replace(/[\u05BE\u2010-\u2014]/gu, "-");
    if (!base) {
      continue;
    }

    if (/^\s+$/u.test(base)) {
      // Collapse whitespace runs and drop leading whitespace.
      if (out.length && out[out.length - 1].folded !== " ") {
        out.push({ folded: " ", raw: " ", index });
      }
      continue;
    }

    for (const folded of base.toLocaleLowerCase()) {
      out.push({ folded, raw, index });
    }
  }

  const isEdgeJunk = (entry: FoldedChar) =>
    entry.folded === " " || TERMINAL_PUNCTUATION.has(entry.folded);

  while (out.length && isEdgeJunk(out[out.length - 1])) {
    out.pop();
  }
  let start = 0;
  while (start < out.length && isEdgeJunk(out[start])) {
    start += 1;
  }

  return out.slice(start);
};

export const foldAnswer = (value: string): string =>
  foldChars(value)
    .map((entry) => entry.folded)
    .join("");

// Accepted variants for a target translation: the full target, each synonym
// segment (`synonymSegments`: , ; / between short pieces), the forms without the parenthetical, the forms
// keeping its content without the brackets ("(se) rendre compte" accepts both
// "rendre compte" and "se rendre compte"), and any extra alternatives
// (altAnswers). Deduped by folded form, empties out.
export const getAcceptedAnswers = (target: string, extra: string[] = []): string[] => {
  // The split is decided on the target as written, then each synonym loses or
  // unwraps its parenthetical: unwrapping first would bring the commas of
  // "réaliser (un rêve, un objectif)" to the top level and accept "un objectif".
  const segments = synonymSegments(target);
  const withoutParens = (text: string) => text.replace(PARENTHETICAL, " ");
  const unwrapped = (text: string) => text.replace(/[()]/g, "");
  const candidates = [
    target,
    ...segments,
    withoutParens(target),
    ...segments.map(withoutParens),
    unwrapped(target),
    ...segments.map(unwrapped),
    ...extra
  ];

  const seen = new Set<string>();
  const variants: string[] = [];
  for (const candidate of candidates) {
    const raw = candidate.trim();
    const key = foldAnswer(raw);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    variants.push(raw);
  }

  return variants.length ? variants : [target];
};

export const levenshtein = (a: string, b: string): number => {
  const source = Array.from(a);
  const goal = Array.from(b);
  if (!source.length) {
    return goal.length;
  }
  if (!goal.length) {
    return source.length;
  }

  let previous = Array.from({ length: goal.length + 1 }, (_, index) => index);
  for (let i = 1; i <= source.length; i += 1) {
    const current = new Array<number>(goal.length + 1).fill(0);
    current[0] = i;
    for (let j = 1; j <= goal.length; j += 1) {
      const cost = source[i - 1] === goal[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost
      );
    }
    previous = current;
  }

  return previous[goal.length];
};

interface WordToken {
  folded: string;
  raw: string;
}

const COMBINING_MARK = /^\p{M}+$/u;

// Words of an answer, split on the folded (collapsed) whitespace. `folded` is
// what alignment compares: the word with its own edge punctuation stripped
// (the set foldChars trims at the string's edges), so "hello," matches
// "hello"; a token made only of that punctuation is not a word and is
// dropped. `raw` is the source slice from the word's first to its last
// character (punctuation included), plus any trailing combining marks, so
// inner quotes (l'eau, חו"ל) and decomposed accents survive for display.
const tokenizeWords = (value: string): WordToken[] => {
  const points = Array.from(value);
  const words: WordToken[] = [];
  let current: FoldedChar[] = [];

  const flush = () => {
    if (!current.length) {
      return;
    }
    let start = 0;
    let end = current.length;
    while (start < end && TERMINAL_PUNCTUATION.has(current[start].folded)) {
      start += 1;
    }
    while (end > start && TERMINAL_PUNCTUATION.has(current[end - 1].folded)) {
      end -= 1;
    }
    if (start < end) {
      const first = current[0].index;
      let last = current[current.length - 1].index;
      while (last + 1 < points.length && COMBINING_MARK.test(points[last + 1])) {
        last += 1;
      }
      words.push({
        folded: current
          .slice(start, end)
          .map((entry) => entry.folded)
          .join(""),
        raw: points.slice(first, last + 1).join("")
      });
    }
    current = [];
  };

  for (const entry of foldChars(value)) {
    if (entry.folded === " ") {
      flush();
    } else {
      current.push(entry);
    }
  }
  flush();

  return words;
};

// Two different words are "similar" (a misspelling rather than another word)
// when their folded edit distance is at most a third of the expected word's
// length, and always when it is a single edit.
const isSimilarWord = (user: string, expected: string): boolean =>
  levenshtein(user, expected) <= Math.max(1, Math.floor(Array.from(expected).length / 3));

type AlignMove = "pair" | "extra" | "missing";

interface WordAlignment {
  edits: number;
  moves: AlignMove[];
}

const TIE_EPSILON = 1e-9;

// Word-level Levenshtein: insert, delete and substitute cost 1, an identical
// (folded) word costs 0. Among alignments with the fewest edits, the one with
// the lowest tiebreak penalty wins: an inserted/deleted word costs 1, a
// substituted pair its normalised character distance (0 to 1), so a word is
// paired with the closest candidate rather than reported missing + extra.
// Remaining ties prefer pairing, then extra, then missing.
const alignWords = (user: WordToken[], goal: WordToken[]): WordAlignment => {
  const rows = user.length + 1;
  const cols = goal.length + 1;
  const edits: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  const penalty: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  const move: (AlignMove | null)[][] = Array.from({ length: rows }, () =>
    new Array<AlignMove | null>(cols).fill(null)
  );

  for (let i = 1; i < rows; i += 1) {
    edits[i][0] = i;
    penalty[i][0] = i;
    move[i][0] = "extra";
  }
  for (let j = 1; j < cols; j += 1) {
    edits[0][j] = j;
    penalty[0][j] = j;
    move[0][j] = "missing";
  }

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const a = user[i - 1].folded;
      const b = goal[j - 1].folded;
      const same = a === b;
      const pairPenalty = same
        ? 0
        : levenshtein(a, b) / Math.max(Array.from(a).length, Array.from(b).length, 1);

      const candidates: Array<[AlignMove, number, number]> = [
        ["pair", edits[i - 1][j - 1] + (same ? 0 : 1), penalty[i - 1][j - 1] + pairPenalty],
        ["extra", edits[i - 1][j] + 1, penalty[i - 1][j] + 1],
        ["missing", edits[i][j - 1] + 1, penalty[i][j - 1] + 1]
      ];

      let best = candidates[0];
      for (const candidate of candidates.slice(1)) {
        if (
          candidate[1] < best[1] ||
          (candidate[1] === best[1] && candidate[2] < best[2] - TIE_EPSILON)
        ) {
          best = candidate;
        }
      }

      move[i][j] = best[0];
      edits[i][j] = best[1];
      penalty[i][j] = best[2];
    }
  }

  const moves: AlignMove[] = [];
  let i = user.length;
  let j = goal.length;
  while (i > 0 || j > 0) {
    const step = move[i][j];
    if (step === "pair") {
      i -= 1;
      j -= 1;
    } else if (step === "extra") {
      i -= 1;
    } else {
      j -= 1;
    }
    moves.push(step ?? "missing");
  }

  return { edits: edits[user.length][goal.length], moves: moves.reverse() };
};

// Word-by-word diff of the user's answer against one expected variant, in
// reading order. Alignment runs on folded words (accents, case, quotes and
// Hebrew final letters never count); entries carry the raw words for display.
export const diffWords = (userAnswer: string, expected: string): WordDiff[] => {
  const user = tokenizeWords(userAnswer);
  const goal = tokenizeWords(expected);
  const { moves } = alignWords(user, goal);

  const entries: WordDiff[] = [];
  let i = 0;
  let j = 0;
  for (const step of moves) {
    if (step === "extra") {
      entries.push({ kind: "extra", user: user[i].raw });
      i += 1;
    } else if (step === "missing") {
      entries.push({ kind: "missing", expected: goal[j].raw });
      j += 1;
    } else {
      const typed = user[i];
      const wanted = goal[j];
      if (typed.folded === wanted.folded) {
        entries.push({ kind: "match", user: typed.raw, expected: wanted.raw });
      } else if (isSimilarWord(typed.folded, wanted.folded)) {
        entries.push({
          kind: "misspelled",
          user: typed.raw,
          expected: wanted.raw,
          chars: diffAnswer(typed.raw, wanted.raw)
        });
      } else {
        entries.push({ kind: "wrong", user: typed.raw, expected: wanted.raw });
      }
      i += 1;
      j += 1;
    }
  }

  return entries;
};

// Comparison key of an answer: its words (edge punctuation stripped per word,
// punctuation-only tokens dropped) joined by single spaces. checkAnswer and
// diffWords both judge on these words, so a verdict and its diff never
// disagree: "hello, world" is "hello world".
const answerKey = (words: WordToken[]): string => words.map((word) => word.folded).join(" ");

const hasParentheses = (value: string): boolean => /[()]/.test(value);

// Strict check: "correct" only when the answer's words (folded, see
// answerKey) equal one accepted variant's exactly. Otherwise `matchedAnswer`
// is the closest variant, by number of word edits first and character edit
// distance second, so a one-letter slip in one word ("ce rendre compte") is
// compared with the phrase it nearly is ("se rendre compte"). On a full tie a
// variant without literal parentheses wins, so the feedback never shows
// "(se)" as a word to type. `distance` is the character edit distance between
// the two keys.
export const checkAnswer = (
  userAnswer: string,
  target: string,
  extra?: string[]
): AnswerCheckResult => {
  const userWords = tokenizeWords(userAnswer);
  const userKey = answerKey(userWords);
  const variants = getAcceptedAnswers(target, extra);

  let closest: { variant: string; words: number; distance: number; parens: boolean } | null =
    null;

  for (const variant of variants) {
    const variantWords = tokenizeWords(variant);
    const variantKey = answerKey(variantWords);
    if (variantKey === userKey) {
      return { verdict: "correct", matchedAnswer: variant, distance: 0 };
    }

    // A variant that still lists several synonyms ("impact, effet") is only
    // there for an exact match; as the feedback's reference it would show the
    // separators and the other synonyms as expected words.
    if (variants.length > 1 && synonymSegments(variant).length > 1) {
      continue;
    }

    const words = alignWords(userWords, variantWords).edits;
    const distance = levenshtein(userKey, variantKey);
    const parens = hasParentheses(variant);
    if (
      !closest ||
      words < closest.words ||
      (words === closest.words && distance < closest.distance) ||
      (words === closest.words && distance === closest.distance && closest.parens && !parens)
    ) {
      closest = { variant, words, distance, parens };
    }
  }

  // `closest` is always set: getAcceptedAnswers never returns an empty array.
  return {
    verdict: "incorrect",
    matchedAnswer: closest?.variant ?? target,
    distance: closest?.distance ?? Array.from(userKey).length
  };
};

// Character diff of the user's answer against the expected variant. Alignment
// runs on the folded code points (so accents/quotes never count as mistakes)
// while segments carry the raw characters for display.
export const diffAnswer = (userAnswer: string, expected: string): DiffSegment[] => {
  const user = foldChars(userAnswer);
  const goal = foldChars(expected);

  const dp: number[][] = Array.from({ length: user.length + 1 }, () =>
    new Array<number>(goal.length + 1).fill(0)
  );
  for (let i = 0; i <= user.length; i += 1) {
    dp[i][0] = i;
  }
  for (let j = 0; j <= goal.length; j += 1) {
    dp[0][j] = j;
  }
  for (let i = 1; i <= user.length; i += 1) {
    for (let j = 1; j <= goal.length; j += 1) {
      const cost = user[i - 1].folded === goal[j - 1].folded ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }

  const segments: DiffSegment[] = [];
  let i = user.length;
  let j = goal.length;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      user[i - 1].folded === goal[j - 1].folded &&
      dp[i][j] === dp[i - 1][j - 1]
    ) {
      segments.push({ char: user[i - 1].raw, kind: "match" });
      i -= 1;
      j -= 1;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      segments.push({ char: user[i - 1].raw, kind: "wrong" });
      i -= 1;
      j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      segments.push({ char: user[i - 1].raw, kind: "extra" });
      i -= 1;
    } else {
      segments.push({ char: goal[j - 1].raw, kind: "missing" });
      j -= 1;
    }
  }

  return segments.reverse();
};
