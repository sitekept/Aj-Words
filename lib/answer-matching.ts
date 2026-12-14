// Strict answer matching for written quiz questions. Folding forgives only
// what is not spelling: case, accents/niqqud, the œ/æ ligatures, quotes
// (חו"ל) and guillemets, invisible format characters, whitespace, edge
// punctuation and Hebrew final letters. Synonym alternatives ("בטן, כרס"),
// optional parentheticals and altAnswers are accepted variants. Around them,
// four things are not spelling either:
// - a hyphen or dash separates words like a space, so "c'est à dire" is
//   "c'est-à-dire" (but never glued: "sousentendre" is a miss, and a hyphen
//   typed where the card has a space is one too);
// - several accepted answers typed at once, in any order, separated by
//   `,` `;` `/`, by one connector word (« ou », « or », « או », « et », « and »)
//   or by a plain space (« aptitude capacité »);
// - on a card tagged « nom », one leading article (« la capacité », « l'absence »,
//   « the ability »), and on one tagged « verbe », a leading « to »;
// - a middle dot or bullet standing between words.
// Anything else, a one-letter typo included, is incorrect (an answer the
// plain comparison of the folded words accepts, see plainKey, is always
// correct), and diffTypedAnswer explains the miss word by word, through
// diffWords.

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

// Guillemets, low and angle quotes, and the degree sign: ignored anywhere,
// like QUOTE_CHARS (« 90° » is « 90 », « « bonjour » » is « bonjour »).
const IGNORED_CHARS = new Set(["«", "»", "‹", "›", "„", "‚", "°"]);

// Invisible format characters (Unicode category Cf): bidi marks and
// isolates, zero-width spaces and joiners, the soft hyphen, the BOM. A Hebrew
// keyboard or a paste can leave them anywhere; they are never spelling.
const FORMAT_CHAR = /^\p{Cf}$/u;

// Ligatures NFD does not decompose. « coeur » is how « cœur » is typed on most
// keyboards; the raw character is kept for display, as accents are.
const LIGATURE_FOLD: Record<string, string> = {
  "œ": "oe",
  "Œ": "oe",
  "æ": "ae",
  "Æ": "ae"
};

// Terminal punctuation is only stripped at the edges of the folded string
// (and at the edges of each word, see tokenizeWords). The middle dot and the
// bullet are here too: standing between words (« נכסים · הון »), they
// separate an enumeration and are not a word to type.
const TERMINAL_PUNCTUATION = new Set([".", "!", "?", "…", ",", ";", ":", "·", "•"]);
// The set before the middle dot and the bullet joined it (see plainKey).
const PLAIN_TERMINAL_PUNCTUATION = new Set([".", "!", "?", "…", ",", ";", ":"]);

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
// Indices (UTF-16) of the separators splitTopLevel splits on.
const topLevelSeparators = (text: string, separators: string): number[] => {
  const markup = parseRichText(text).filter((segment) => segment.kind !== "text");
  const inMarkup = (index: number) =>
    markup.some((segment) => index >= segment.start && index < segment.end);
  const found: number[] = [];
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inMarkup(index)) {
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") depth = Math.max(0, depth - 1);
    const numeric =
      char === "/" && DIGIT.test(text[index - 1] ?? "") && DIGIT.test(text[index + 1] ?? "");
    if (depth === 0 && separators.includes(char) && !numeric) {
      found.push(index);
    }
  }
  return found;
};

const splitTopLevel = (text: string, separators: string): string[] => {
  const pieces: string[] = [];
  let start = 0;
  for (const index of topLevelSeparators(text, separators)) {
    pieces.push(text.slice(start, index));
    start = index + 1;
  }
  pieces.push(text.slice(start));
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
  // The source character, for display.
  raw: string;
  // Position of `folded` among the letters its source character folds to:
  // always 0, except for a ligature (« œ » → « o » 0, « e » 1). diffAnswer
  // uses it to render such a character once when it matches whole.
  part: number;
  // Code-point index of `raw` in the source string, so a word can be sliced
  // back out of it with its quotes and combining marks intact.
  index: number;
}

// What one code point folds to: "" when it is ignored, " " for whitespace,
// else its lowercased letters. A pure function of the code point, memoised:
// it runs for every character of every answer compared.
const POINT_FOLD = { plain: new Map<string, string>(), full: new Map<string, string>() };
const foldedPoint = (raw: string, plain: boolean): string => {
  const memo = plain ? POINT_FOLD.plain : POINT_FOLD.full;
  const known = memo.get(raw);
  if (known !== undefined) {
    return known;
  }
  let base = "";
  if (!QUOTE_CHARS.has(raw) && (plain || (!IGNORED_CHARS.has(raw) && !FORMAT_CHAR.test(raw)))) {
    // NFD then drop combining marks: French accents and Hebrew niqqud. Hebrew
    // final letters are folded to their regular forms in the same step, so a
    // typed answer matches whichever form the keyboard or the card used — and
    // so is every dash (the Hebrew maqaf ־, en/em dashes) to a hyphen:
    // « א־סימטרית » typed on a Hebrew keyboard matches « א-סימטרית ». The
    // hyphen stays in the folded string (foldAnswer keys choice options and
    // bundle duplicates with it); tokenizeWords is what reads it as a space.
    base = ((plain ? undefined : LIGATURE_FOLD[raw]) ?? raw)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[ךםןףץ]/gu, (letter) => HEBREW_FINAL_FOLD[letter])
      .replace(/[\u05BE\u2010-\u2014]/gu, "-");
    base = /^\s+$/u.test(base) ? " " : base.toLocaleLowerCase();
  }
  memo.set(raw, base);
  return base;
};

// Per-code-point fold that remembers the original character, so diffAnswer can
// align on folded text but render the raw (accented, quoted) characters.
// `plain` is the fold as it was before guillemets, the degree sign, format
// characters, ligatures and the middle dot and bullet were added to it: only
// plainKey uses it.
const foldChars = (value: string, plain = false): FoldedChar[] => {
  const out: FoldedChar[] = [];
  const points = Array.from(value);

  for (let index = 0; index < points.length; index += 1) {
    const raw = points[index];
    const base = foldedPoint(raw, plain);
    if (!base) {
      continue;
    }

    if (base === " ") {
      // Collapse whitespace runs and drop leading whitespace.
      if (out.length && out[out.length - 1].folded !== " ") {
        out.push({ folded: " ", raw: " ", index, part: 0 });
      }
      continue;
    }

    let part = 0;
    for (const folded of base) {
      out.push({ folded, raw, index, part });
      part += 1;
    }
  }

  const terminal = plain ? PLAIN_TERMINAL_PUNCTUATION : TERMINAL_PUNCTUATION;
  const isEdgeJunk = (entry: FoldedChar) => entry.folded === " " || terminal.has(entry.folded);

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

// Every candidate getAcceptedAnswers considers, trimmed, before the dedupe.
const acceptedCandidates = (target: string, extra: string[] = []): string[] => {
  // The split is decided on the target as written, then each synonym loses or
  // unwraps its parenthetical: unwrapping first would bring the commas of
  // "réaliser (un rêve, un objectif)" to the top level and accept "un objectif".
  const segments = synonymSegments(target);
  const withoutParens = (text: string) => text.replace(PARENTHETICAL, " ");
  const unwrapped = (text: string) => text.replace(/[()]/g, "");
  return [
    target,
    ...segments,
    withoutParens(target),
    ...segments.map(withoutParens),
    unwrapped(target),
    ...segments.map(unwrapped),
    ...extra
  ].map((candidate) => candidate.trim());
};

// Accepted variants for a target translation: the full target, each synonym
// segment (`synonymSegments`: , ; / between short pieces), the forms without
// the parenthetical, the forms keeping its content without the brackets ("(se)
// rendre compte" accepts both "rendre compte" and "se rendre compte"), and any
// extra alternatives (altAnswers). Deduped by folded form, empties out.
export const getAcceptedAnswers = (target: string, extra: string[] = []): string[] => {
  const seen = new Set<string>();
  const variants: string[] = [];
  for (const raw of acceptedCandidates(target, extra)) {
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

  // Two rows, reused: this runs for every variant of every miss.
  let previous = new Int32Array(goal.length + 1);
  let current = new Int32Array(goal.length + 1);
  for (let j = 0; j <= goal.length; j += 1) {
    previous[j] = j;
  }
  for (let i = 1; i <= source.length; i += 1) {
    current[0] = i;
    const char = source[i - 1];
    for (let j = 1; j <= goal.length; j += 1) {
      const cost = char === goal[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    [previous, current] = [current, previous];
  }

  return previous[goal.length];
};

interface WordToken {
  folded: string;
  raw: string;
  // The word as written, lowercased, accents and apostrophes kept (niqqud and
  // format characters dropped): what a
  // leading article or a connector is recognised on, so « à » is never the
  // article « a », nor « dès » « des », nor « où » « ou ».
  bare: string;
  // Joined to the previous word by a dash with no space around it
  // (« entendre » in « sous-entendre »). A typed word may be joined only where
  // the expected one is: a space may stand for a hyphen, not the reverse.
  joined: boolean;
  // `raw` with the joining dash in front, to show a hyphen typed where the
  // card has a space.
  joinedRaw: string;
  // For « l'absence »: the folded word without its elided article
  // (« absence »), or null.
  elided: string | null;
}

const COMBINING_MARK = /^\p{M}+$/u;
const HEBREW_POINTS = /[֑-ׇ]/gu;
// « l' » glued to a word, as typed (the fold strips the apostrophe).
const ELIDED_ARTICLE = /^l['’‘`´]\p{L}/u;

// Words of an answer, split on the folded (collapsed) whitespace and on
// dashes (everything foldChars folds to "-"): a hyphen separates words like a
// space, so « c'est à dire » and « c'est-à-dire » have the same words; a dash
// standing alone (« מלאי סגירה – מאזן ») or left dangling (« אף על פי ש- ») is
// not a word. A dash with no word before it and a digit after it is a minus
// sign and stays in the word. `folded` is what alignment compares: the word
// with its own edge punctuation stripped (the set foldChars trims at the
// string's edges), so "hello," matches "hello"; a token made only of that
// punctuation is not a word and is dropped. `raw` is the source slice from the
// word's first to its last character (punctuation included), plus any
// trailing combining marks, so inner quotes (l'eau, חו"ל) and decomposed
// accents survive for display.
const tokenizeWords = (value: string): WordToken[] => {
  const points = Array.from(value);
  const chars = foldChars(value);
  const words: WordToken[] = [];
  let current: FoldedChar[] = [];
  // The word being read follows a joining dash, at this code-point index.
  let currentDash = -1;
  // A dash run right after a word, at this index: the next word is joined.
  let pendingDash = -1;

  const flush = (): boolean => {
    const entries = current;
    current = [];
    let start = 0;
    let end = entries.length;
    while (start < end && TERMINAL_PUNCTUATION.has(entries[start].folded)) {
      start += 1;
    }
    while (end > start && TERMINAL_PUNCTUATION.has(entries[end - 1].folded)) {
      end -= 1;
    }
    if (start >= end) {
      return false;
    }
    const withMarks = (last: number) => {
      while (last + 1 < points.length && COMBINING_MARK.test(points[last + 1])) {
        last += 1;
      }
      return last;
    };
    const first = entries[0].index;
    const last = withMarks(entries[entries.length - 1].index);
    const folded = entries
      .slice(start, end)
      .map((entry) => entry.folded)
      .join("");
    const written = points.slice(entries[start].index, withMarks(entries[end - 1].index) + 1).join("");
    // Printable ASCII has nothing to normalise, drop or mark.
    const bare = /^[\x20-\x7e]*$/.test(written)
      ? written.toLocaleLowerCase()
      : Array.from(written)
          .filter((point) => !FORMAT_CHAR.test(point))
          .join("")
          .normalize("NFC")
          .toLocaleLowerCase()
          .replace(HEBREW_POINTS, "");
    const raw = points.slice(first, last + 1).join("");
    words.push({
      folded,
      raw,
      bare,
      joined: currentDash >= 0,
      joinedRaw: currentDash >= 0 ? points.slice(currentDash, last + 1).join("") : raw,
      elided: ELIDED_ARTICLE.test(bare) ? Array.from(folded).slice(1).join("") : null
    });
    return true;
  };

  for (let position = 0; position < chars.length; position += 1) {
    const entry = chars[position];
    if (entry.folded === " ") {
      if (current.length) {
        flush();
      }
      pendingDash = -1;
      continue;
    }
    if (entry.folded === "-") {
      if (current.length) {
        pendingDash = flush() ? entry.index : -1;
        continue;
      }
      const minus = pendingDash < 0 && DIGIT.test(chars[position + 1]?.folded ?? "");
      if (!minus) {
        // A dash run keeps the index of its first dash; a dash after a space
        // or at the start joins nothing.
        continue;
      }
    }
    if (!current.length) {
      currentDash = pendingDash;
      pendingDash = -1;
    }
    current.push(entry);
  }
  if (current.length) {
    flush();
  }

  return words;
};

// Same word for the verdict and the alignment: same folded letters, and a
// typed hyphen only where the expected word has one.
const isSameWord = (typed: WordToken, expected: WordToken): boolean =>
  typed.folded === expected.folded && (!typed.joined || expected.joined);

// Two different words are "similar" (a misspelling rather than another word)
// when their folded edit distance is at most a third of the expected word's
// length, and always when it is a single edit.
const isSimilarWord = (user: string, expected: string): boolean =>
  levenshtein(user, expected) <= Math.max(1, Math.floor(Array.from(expected).length / 3));

type AlignMove = "pair" | "extra" | "missing";

interface WordAlignment {
  edits: number;
  // The tiebreak penalty of the chosen alignment (see alignWords).
  penalty: number;
  moves: AlignMove[];
}

const TIE_EPSILON = 1e-9;

// The fewest word edits between two answers: alignWords' `edits`, which its
// tiebreak never changes, without the tiebreak's cost.
const wordEdits = (user: WordToken[], goal: WordToken[]): number => {
  let previous = Array.from({ length: goal.length + 1 }, (_, index) => index);
  for (let i = 1; i <= user.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= goal.length; j += 1) {
      const cost = isSameWord(user[i - 1], goal[j - 1]) ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[goal.length];
};

// Word-level Levenshtein: insert, delete and substitute cost 1, an identical
// word (isSameWord) costs 0. Among alignments with the fewest edits, the one with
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
      const same = isSameWord(user[i - 1], goal[j - 1]);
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

  return {
    edits: edits[user.length][goal.length],
    penalty: penalty[user.length][goal.length],
    moves: moves.reverse()
  };
};

// Word-by-word diff of the user's answer against one expected variant, in
// reading order. Alignment runs on folded words (accents, case, quotes and
// Hebrew final letters never count) split as tokenizeWords splits them, so a
// compound gets one entry per part; entries carry the raw words for display.
// A hyphen typed where the card has a space is the one difference inside a
// word that is not a letter: the typed word is shown with its dash, as a
// misspelling.
//
// `options.tags` are the card's, as checkAnswer takes them. When they allow a
// leading word (leadWordsFor: an article on a « nom », « to » on a « verbe »)
// and the typed answer opens with one, the diff sets it aside if the rest of
// the answer then aligns strictly better (fewer word edits, then a lower
// tiebreak penalty) — so never when the expected variant itself opens with
// that word and the typed one has it once (« la demande » against « la
// demande monte »), and never for a typed answer that is only that word. A
// separate leading word set aside comes first as a `match` of itself
// (`expected` is the word as typed). An elided « l' » set aside stays in its
// word: that word is aligned without it, keeps `user` as typed (« l'absense »),
// and, when misspelled, its `chars` show « l' » as matching letters. Leading
// words are recognised with their accents, as in checkAnswer: « à » is not
// « a ». Without options, or with tags that allow no leading word, the diff
// is the same as with none.
export const diffWords = (
  userAnswer: string,
  expected: string,
  options?: AnswerCheckOptions
): WordDiff[] => {
  const typedWords = tokenizeWords(userAnswer);
  const goal = tokenizeWords(expected);
  let user = typedWords;
  let alignment = alignWords(user, goal);
  let lead: WordToken | null = null;
  let elided = false;

  const leads = leadWordsFor(options?.tags);
  if (leads.size && typedWords.length) {
    const [first, ...rest] = typedWords;
    const alignsBetter = (candidate: WordAlignment) =>
      candidate.edits < alignment.edits ||
      (candidate.edits === alignment.edits && candidate.penalty < alignment.penalty - TIE_EPSILON);
    if (leads.has(first.bare) && rest.length && !rest[0].joined) {
      const candidate = alignWords(rest, goal);
      if (alignsBetter(candidate)) {
        lead = first;
        user = rest;
        alignment = candidate;
      }
    } else if (leads.has(ELIDED_LEAD) && first.elided && !first.joined) {
      const withoutArticle = [{ ...first, folded: first.elided }, ...rest];
      const candidate = alignWords(withoutArticle, goal);
      if (alignsBetter(candidate)) {
        elided = true;
        user = withoutArticle;
        alignment = candidate;
      }
    }
  }

  const entries: WordDiff[] = lead ? [{ kind: "match", user: lead.raw, expected: lead.raw }] : [];
  let i = 0;
  let j = 0;
  for (const step of alignment.moves) {
    if (step === "extra") {
      entries.push({ kind: "extra", user: user[i].raw });
      i += 1;
    } else if (step === "missing") {
      entries.push({ kind: "missing", expected: goal[j].raw });
      j += 1;
    } else {
      const typed = user[i];
      const wanted = goal[j];
      const shown = typed.joined && !wanted.joined ? typed.joinedRaw : typed.raw;
      if (isSameWord(typed, wanted)) {
        entries.push({ kind: "match", user: typed.raw, expected: wanted.raw });
      } else if (isSimilarWord(typed.folded, wanted.folded)) {
        entries.push({
          kind: "misspelled",
          user: shown,
          expected: wanted.raw,
          chars: elided && i === 0 ? elidedWordChars(shown, wanted.raw) : diffAnswer(shown, wanted.raw)
        });
      } else {
        entries.push({ kind: "wrong", user: shown, expected: wanted.raw });
      }
      i += 1;
      j += 1;
    }
  }

  return entries;
};

// Character diff of a word typed with an elided article (« l'absense ») against
// the expected word: « l' » (and any edge punctuation before it) as matching
// characters, then the rest of the word diffed as usual.
const elidedWordChars = (typed: string, expected: string): DiffSegment[] => {
  const points = Array.from(typed);
  const apostrophe = points.findIndex((point, index) => index > 0 && QUOTE_CHARS.has(point));
  const prefix = points.slice(0, apostrophe + 1);
  return [
    ...prefix.map((char): DiffSegment => ({ char, kind: "match" })),
    ...diffAnswer(points.slice(apostrophe + 1).join(""), expected)
  ];
};

// Key of an answer's words (tokenizeWords) for `distance` only: their folded
// forms joined by a space, or by a hyphen where a word is joined to the
// previous one. The verdict and the diff compare the words themselves
// (isSameWord), so they never disagree: "hello, world" is "hello world".
const answerKey = (words: WordToken[]): string =>
  words.map((word, index) => (index ? (word.joined ? "-" : " ") : "") + word.folded).join("");

const hasParentheses = (value: string): boolean => /[()]/.test(value);

/** What the card tells the checker beyond its answer. */
export interface AnswerCheckOptions {
  /**
   * The card's tags, as stored (French part-of-speech tags, never
   * translated): « nom » lets one leading article be typed, « verbe » a
   * leading « to ».
   */
  tags?: readonly string[];
}

// Leading words a typed answer may carry, by tag. « l' » stands for the
// elided article glued to the next word (« l'absence »).
const ELIDED_LEAD = "l'";
const NOUN_LEADS = ["le", "la", "les", "un", "une", "des", "the", "a", "an", ELIDED_LEAD];
const VERB_LEADS = ["to"];

const leadWordsFor = (tags: readonly string[] | undefined): ReadonlySet<string> => {
  const leads = new Set<string>();
  for (const tag of tags ?? []) {
    const key = tag.trim().toLocaleLowerCase();
    if (key === "nom") NOUN_LEADS.forEach((lead) => leads.add(lead));
    if (key === "verbe") VERB_LEADS.forEach((lead) => leads.add(lead));
  }
  return leads;
};

// One of these may stand between two accepted answers typed at once
// (« capacité ou aptitude »). Compared on the word as written (`bare`).
const CONNECTORS = new Set(["ou", "or", "או", "et", "and"]);

// Whether `expected` (a variant's words) is typed at `at`. With `elided`, the
// first typed word is read without its elided article (« l'absence »).
const matchesAt = (
  typed: WordToken[],
  at: number,
  expected: WordToken[],
  elided: boolean
): boolean => {
  if (!expected.length || at + expected.length > typed.length) {
    return false;
  }
  return expected.every((word, offset) => {
    const typedWord = typed[at + offset];
    if (offset === 0 && elided) {
      return !typedWord.joined && typedWord.elided === word.folded;
    }
    return isSameWord(typedWord, word);
  });
};

const NO_VARIANT_YET = -2;

// Reads `typed` as accepted answers one after the other: each may be preceded
// by one lead word, separate or elided (see leadWordsFor), and with `single`
// false they follow each other directly or with one connector between two of
// them; with `single` true, exactly one answer. Returns the index in
// `variants` of the first answer read, or -1 when the words cannot be read
// so. A connector that is part of a variant (« plus ou moins ») is read as
// part of it.
const readAnswers = (
  typed: WordToken[],
  variants: WordToken[][],
  leads: ReadonlySet<string>,
  single: boolean
): number => {
  const count = typed.length;
  // slot[p]: an answer may start at p; the value is the first answer read
  // before it (NO_VARIANT_YET at the start). done[p]: an answer ends at p.
  const slot = new Array<number>(count + 1).fill(-1);
  const done = new Array<number>(count + 1).fill(-1);
  slot[0] = NO_VARIANT_YET;

  for (let position = 0; position <= count; position += 1) {
    if (!single && position > 0 && done[position] >= 0) {
      if (slot[position] === -1) slot[position] = done[position];
      if (position < count && CONNECTORS.has(typed[position].bare) && slot[position + 1] === -1) {
        slot[position + 1] = done[position];
      }
    }
    if (position === count || slot[position] === -1) {
      continue;
    }

    const starts: Array<[number, boolean]> = [[position, false]];
    if (leads.has(typed[position].bare)) starts.push([position + 1, false]);
    if (leads.has(ELIDED_LEAD) && typed[position].elided) starts.push([position, true]);

    for (const [at, elided] of starts) {
      variants.forEach((variant, index) => {
        if (!matchesAt(typed, at, variant, elided)) return;
        const end = at + variant.length;
        if (done[end] === -1) done[end] = slot[position] === NO_VARIANT_YET ? index : slot[position];
      });
    }
  }

  return done[count];
};

// Rule for several answers typed at once: the typed text, split at its
// top-level `,` `;` `/` (splitTopLevel: never inside parentheses or markup,
// never a `/` between digits), is a list of pieces each of which reads as
// accepted answers (readAnswers). Also tried split at `,` `;` only, so a
// variant holding a slash (« TCP/IP ») can be listed. Returns the index of the
// first answer read, or -1.
const readAnswerList = (
  userAnswer: string,
  userWords: WordToken[],
  variants: WordToken[][],
  leads: ReadonlySet<string>
): number => {
  // With no separator at all, the one piece is the whole answer.
  if (!/[,;/]/.test(userAnswer)) {
    return readAnswers(userWords, variants, leads, false);
  }
  // The second split differs from the first only when there is a slash.
  for (const separators of userAnswer.includes("/") ? [",;/", ",;"] : [",;"]) {
    const pieces = splitTopLevel(userAnswer, separators)
      .map(tokenizeWords)
      .filter((words) => words.length);
    if (!pieces.length) continue;
    const firsts = pieces.map((words) => readAnswers(words, variants, leads, false));
    if (firsts.every((first) => first >= 0)) return firsts[0];
  }
  return -1;
};

// The comparison this checker made before hyphens, lists, leading words and
// the new folds were added: the answer's words split on whitespace only, each
// stripped of its edge punctuation, punctuation-only words dropped, under the
// plain fold. checkAnswer still accepts an answer whose plain key is the
// plain key of one of the candidates getAcceptedAnswers derives (see
// plainVariantKeys; a duplicate candidate only repeats a key), so it refuses
// nothing it accepted then — an answer made only of punctuation
// (« - », « … ») included, which has no word for the rules above.
const plainKey = (value: string): string => {
  const words: string[] = [];
  let current: string[] = [];
  const push = () => {
    let start = 0;
    let end = current.length;
    while (start < end && PLAIN_TERMINAL_PUNCTUATION.has(current[start])) start += 1;
    while (end > start && PLAIN_TERMINAL_PUNCTUATION.has(current[end - 1])) end -= 1;
    if (start < end) words.push(current.slice(start, end).join(""));
    current = [];
  };
  for (const entry of foldChars(value, true)) {
    if (entry.folded === " ") push();
    else current.push(entry.folded);
  }
  push();
  return words.join(" ");
};

// The variants of the plain comparison, with their plain keys: the candidates
// whose plain fold is not empty, or the target alone.
const plainVariantKeys = (target: string, extra?: string[]): Array<[string, string]> => {
  const plainFold = (text: string) =>
    foldChars(text, true)
      .map((entry) => entry.folded)
      .join("");
  const variants = acceptedCandidates(target, extra).filter((candidate) => plainFold(candidate));
  return (variants.length ? variants : [target]).map((variant) => [variant, plainKey(variant)]);
};

interface TargetVariant {
  variant: string;
  words: WordToken[];
  // A variant that still lists several synonyms ("impact, effet"): its
  // synonyms are variants too, so it is only there for an exact match.
  list: boolean;
}

interface TargetReading {
  variants: TargetVariant[];
  singles: TargetVariant[];
  lists: TargetVariant[];
  plain: Array<[string, string]>;
}

// What checkAnswer derives from a target alone, memoised by target and
// altAnswers: a quiz checks the same card again on every render, and a
// regression test checks thousands of answers against each card. A pure
// function of its key; the memo is cleared whenever it grows past a few
// hundred targets.
const TARGET_MEMO = new Map<string, TargetReading>();
const TARGET_MEMO_SIZE = 512;
const readTarget = (target: string, extra?: string[]): TargetReading => {
  const key = JSON.stringify([target, extra ?? []]);
  const known = TARGET_MEMO.get(key);
  if (known) {
    return known;
  }
  const variants = getAcceptedAnswers(target, extra).map((variant, _index, all) => ({
    variant,
    words: tokenizeWords(variant),
    list: all.length > 1 && synonymSegments(variant).length > 1
  }));
  const reading: TargetReading = {
    variants,
    singles: variants.filter((entry) => !entry.list),
    lists: variants.filter((entry) => entry.list),
    plain: plainVariantKeys(target, extra)
  };
  if (TARGET_MEMO.size >= TARGET_MEMO_SIZE) {
    TARGET_MEMO.clear();
  }
  TARGET_MEMO.set(key, reading);
  return reading;
};

// The accepted variant an answer is, or null: the rules of checkAnswer, in its
// order, without the search for the closest variant a miss needs — what
// diffPiece asks of every run of words it tries.
const acceptedVariant = (
  userAnswer: string,
  userWords: WordToken[],
  reading: TargetReading,
  leads: ReadonlySet<string>
): string | null => {
  const { singles, lists, plain: plainVariants } = reading;
  // Single answers first, so a list is reported only when nothing else matched.
  const singleWords = singles.map((entry) => entry.words);
  const whole = readAnswers(userWords, singleWords, leads, true);
  if (whole >= 0) return singles[whole].variant;
  const listed = readAnswerList(userAnswer, userWords, singleWords, leads);
  if (listed >= 0) return singles[listed].variant;
  const wholeList = readAnswers(userWords, lists.map((entry) => entry.words), leads, true);
  if (wholeList >= 0) return lists[wholeList].variant;
  const typedPlain = plainKey(userAnswer);
  const plain = plainVariants.find(([, key]) => key === typedPlain);
  return plain ? plain[0] : null;
};

// Strict check: "correct" only when the answer's words (folded, see
// tokenizeWords) are, exactly, one accepted variant, or a list of accepted
// variants in any order, separated by `,` `;` `/`, by one connector word or by
// nothing but a space (see readAnswerList, readAnswers). Each may be preceded
// by one leading word the card's tags allow (`options.tags`: an article on a
// « nom », « to » on a « verbe »), on the typed side only. Last, an answer
// whose plain key is a variant's is correct too (plainKey). A correct answer
// reports the variant it matched — for an answer read as several variants,
// the first one read, never the list — and `distance` 0.
// Otherwise `matchedAnswer` is the closest variant, by number of word edits
// first and character edit distance second, so a one-letter slip in one word
// ("ce rendre compte") is compared with the phrase it nearly is ("se rendre
// compte"). On a full tie a variant without literal parentheses wins, so the
// feedback never shows "(se)" as a word to type. `distance` is the character
// edit distance between the two keys (answerKey).
export const checkAnswer = (
  userAnswer: string,
  target: string,
  extra?: string[],
  options?: AnswerCheckOptions
): AnswerCheckResult => {
  const userWords = tokenizeWords(userAnswer);
  const reading = readTarget(target, extra);
  const { variants, singles } = reading;
  const accepted = acceptedVariant(userAnswer, userWords, reading, leadWordsFor(options?.tags));
  if (accepted !== null) return { verdict: "correct", matchedAnswer: accepted, distance: 0 };
  const userKey = answerKey(userWords);

  let closest: { variant: string; words: number; distance: number; parens: boolean } | null =
    null;

  // As the feedback's reference, a list would show the separators and the
  // other synonyms as expected words.
  for (const { variant, words: variantWords } of singles.length ? singles : variants) {
    const words = wordEdits(userWords, variantWords);
    // More word edits than the closest so far: it cannot win, whatever its
    // character distance.
    if (closest && words > closest.words) continue;
    const distance = levenshtein(userKey, answerKey(variantWords));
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

const errorCount = (entries: WordDiff[]): number =>
  entries.filter((entry) => entry.kind !== "match").length;

// How well a reading explains a miss, lower first: the entries that are not
// `match`, then, among those, the ones that are not `misspelled` — at equal
// errors, a reading that pins the mistake as a misspelling of an accepted
// word tells the student more than one that calls it an extra, wrong or
// missing word.
const readingCost = (entries: WordDiff[]): { errors: number; unpinned: number } => {
  let errors = 0;
  let unpinned = 0;
  for (const entry of entries) {
    if (entry.kind === "match") continue;
    errors += 1;
    if (entry.kind !== "misspelled") unpinned += 1;
  }
  return { errors, unpinned };
};

// A list of synonyms is short. Past this many typed words the answer is not
// read as a list at all (reading (a) only): the list readings cost a
// checkAnswer and a diffWords per cut, and the quiz recomputes the diff at
// every render, so a pasted paragraph must not make the screen wait.
const MAX_LIST_READING_WORDS = 30;

// One `match` per typed word, the word as typed on both sides: how a correct
// answer that is not one single variant (a list) reads.
const typedAsMatches = (text: string): WordDiff[] =>
  tokenizeWords(text).map((word) => ({ kind: "match", user: word.raw, expected: word.raw }));

// One `extra` per typed word, as diffWords shows an extra word.
const typedAsExtras = (text: string): WordDiff[] =>
  tokenizeWords(text).map((word) => ({ kind: "extra", user: word.raw }));

// Where each word of a text lies in it, as [start, end): a token's `raw` is an
// exact slice of the text it was read from, and the tokens follow its order.
const wordSpans = (text: string, words: WordToken[]): Array<[number, number]> | null => {
  const spans: Array<[number, number]> = [];
  let cursor = 0;
  for (const word of words) {
    const at = text.indexOf(word.raw, cursor);
    if (at < 0) return null;
    cursor = at + word.raw.length;
    spans.push([at, cursor]);
  }
  return spans;
};

// A slice of the typed answer as a list reading reads it: `right` when it is
// itself an accepted answer, `whole` when it is an entire piece of the reading
// (and not the accepted first or last words of a piece that holds more).
interface ReadRun {
  text: string;
  right: boolean;
  whole: boolean;
}

// What one diffTypedAnswer call already worked out, by the text of the piece:
// the readings cut the same answer many ways and meet the same slices again.
interface PieceMemo {
  accepted: Map<string, boolean>;
  pieces: Map<string, { entries: WordDiff[]; runs: ReadRun[] }>;
}

// The diff of one piece of a typed list. A piece is one of four things: an
// accepted answer (`right`: all `match`); a misspelling of its closest
// variant (its diffWords holds only `match` and `misspelled` entries, an
// allowed leading word being a `match`), shown as that diff; an accepted
// answer with other words before or after it (« de même que » for
// « de même »: its first words, its last words, or both, are each accepted as
// they stand — the longest such run first, at least one word left over),
// shown as that answer `match` and the other words `extra`; or not an answer,
// every word `extra` — pairing it with an unrelated variant would invent
// `wrong` and `missing` words for an answer the learner never tried. So a
// list reading never yields `wrong` or `missing`, and a right answer with a
// word left out (« rendre » for « (se) rendre compte ») is `extra` too.
const diffPiece = (
  piece: string,
  target: string,
  extra: string[] | undefined,
  options: AnswerCheckOptions | undefined,
  memo: PieceMemo
): { entries: WordDiff[]; runs: ReadRun[] } => {
  const known = memo.pieces.get(piece);
  if (known) return known;
  const read = (): { entries: WordDiff[]; runs: ReadRun[] } => {
    const check = checkAnswer(piece, target, extra, options);
    const diff = diffWords(piece, check.matchedAnswer, options);
    if (check.verdict === "correct") {
      memo.accepted.set(piece, true);
      return {
        entries: errorCount(diff) ? typedAsMatches(piece) : diff,
        runs: [{ text: piece, right: true, whole: true }]
      };
    }
    const stray = { text: piece, right: false, whole: true };
    if (diff.every((entry) => entry.kind === "match" || entry.kind === "misspelled")) {
      return { entries: diff, runs: [stray] };
    }
    const words = tokenizeWords(piece);
    const spans = wordSpans(piece, words);
    if (!spans || words.length < 2) return { entries: typedAsExtras(piece), runs: [stray] };
    const reading = readTarget(target, extra);
    const leads = leadWordsFor(options?.tags);
    const accepted = (from: number, to: number): boolean => {
      const text = piece.slice(spans[from][0], spans[to - 1][1]);
      let answer = memo.accepted.get(text);
      if (answer === undefined) {
        answer = acceptedVariant(text, tokenizeWords(text), reading, leads) !== null;
        memo.accepted.set(text, answer);
      }
      return answer;
    };
    // No run longer than every answer of the card listed once, each with a
    // leading word and a connector, is looked at: a longer one repeats an
    // answer, and the search must stay short on a long typed text.
    const answers = reading.singles.length ? reading.singles : reading.variants;
    const longest = answers.reduce((sum, answer) => sum + answer.words.length + 2, 0);
    // The longest accepted run of first words, then the longest accepted run
    // of last words in what is left, one word at least staying outside both.
    let head = Math.min(words.length - 1, longest);
    while (head > 0 && !accepted(0, head)) head -= 1;
    let tail = Math.min(words.length - head - (head ? 1 : 0), words.length - 1, longest);
    while (tail > 0 && !accepted(words.length - tail, words.length)) tail -= 1;
    if (!head && !tail) return { entries: typedAsExtras(piece), runs: [stray] };
    const lastStart = words.length - tail;
    const entries = words.map((word, index): WordDiff =>
      index < head || index >= lastStart
        ? { kind: "match", user: word.raw, expected: word.raw }
        : { kind: "extra", user: word.raw }
    );
    const headEnd = head ? spans[head - 1][1] : 0;
    const tailStart = tail ? spans[lastStart][0] : piece.length;
    const runs: ReadRun[] = [
      { text: piece.slice(0, headEnd), right: true, whole: false },
      { text: piece.slice(headEnd, tailStart), right: false, whole: false },
      { text: piece.slice(tailStart), right: true, whole: false }
    ].filter((run) => run.text.length > 0);
    return { entries, runs };
  };
  const result = read();
  memo.pieces.set(piece, result);
  return result;
};

type ListPart = { piece: string } | { connector: WordToken };

// The connector words of a piece (CONNECTORS) that stand between two words:
// something before them in the piece, something after.
const connectorsOf = (piece: string): Array<{ start: number; end: number; word: WordToken }> => {
  const chunks = Array.from(piece.matchAll(/\S+/gu));
  const found: Array<{ start: number; end: number; word: WordToken }> = [];
  chunks.forEach((chunk, index) => {
    const words = tokenizeWords(chunk[0]);
    const start = chunk.index ?? 0;
    if (
      words.length === 1 &&
      CONNECTORS.has(words[0].bare) &&
      tokenizeWords(piece.slice(0, start)).length &&
      chunks.slice(index + 1).some((next) => tokenizeWords(next[0]).length)
    ) {
      found.push({ start, end: start + chunk[0].length, word: words[0] });
    }
  });
  return found;
};

// Cuts a piece at the given connectors (all of them by default), each cut
// leaving the words before and after it as two pieces.
const cutAtConnectors = (
  piece: string,
  connectors = connectorsOf(piece)
): ListPart[] => {
  const parts: ListPart[] = [];
  let start = 0;
  for (const connector of connectors) {
    const before = piece.slice(start, connector.start);
    if (!tokenizeWords(before).length) continue;
    parts.push({ piece: before }, { connector: connector.word });
    start = connector.end;
  }
  parts.push({ piece: piece.slice(start) });
  return parts;
};

// A list reading: its entries, and the runs it is made of in typing order
// (each an exact slice of the typed answer, see ReadRun).
interface ListReading {
  entries: WordDiff[];
  runs: ReadRun[];
}

// The pieces' diffs in typing order, or null when no piece is itself, as a
// whole, an accepted answer: such a reading is not a list of answers but one
// wrong answer, which reading (a) explains.
const diffParts = (
  parts: ListPart[],
  target: string,
  extra: string[] | undefined,
  options: AnswerCheckOptions | undefined,
  memo: PieceMemo
): ListReading | null => {
  const runs: ReadRun[] = [];
  const entries = parts.flatMap((part): WordDiff[] => {
    if ("connector" in part) {
      return [{ kind: "match", user: part.connector.raw, expected: part.connector.raw }];
    }
    const piece = diffPiece(part.piece, target, extra, options, memo);
    runs.push(...piece.runs);
    return piece.entries;
  });
  return runs.some((run) => run.right && run.whole) ? { entries, runs } : null;
};

// Whether a reading (`entries`) shows every typed word that lies in a right
// run of `list` as a `match` — a leading word of the run included, since the
// run holds it; with `wholeOnly`, only the runs that are an entire piece
// count. Words are placed by their offset in the typed text (a run is an
// exact slice of it, a token's `raw` too), so a word glued across a separator
// (« capacité,aptitud ») lies in the right run it overlaps. A list reading
// cut at a `/` typed between two spaces has no entry for that slash, which the
// tokenizer reads as a word: a typed word that is a slash alone is paired
// with an entry only when that entry is a slash too, and passed over
// otherwise. When the reading's words cannot be paired with the typed ones,
// it is not shown to respect the runs either.
const keepsRightPieces = (
  userAnswer: string,
  entries: WordDiff[],
  list: ListReading,
  wholeOnly = false
): boolean => {
  const ranges: Array<[number, number]> = [];
  let cursor = 0;
  for (const run of list.runs) {
    const at = userAnswer.indexOf(run.text, cursor);
    if (at < 0) return false;
    if (run.right && (run.whole || !wholeOnly)) ranges.push([at, at + run.text.length]);
    cursor = at + run.text.length;
  }
  const typed = entries.filter((entry) => entry.kind !== "missing");
  const words = tokenizeWords(userAnswer);
  const spans = wordSpans(userAnswer, words);
  if (!spans) return false;
  const slashAlone = (text: string) => text.includes("/") && !/[\p{L}\p{N}]/u.test(text);
  let next = 0;
  for (const [index, [at, end]] of spans.entries()) {
    const entry = typed[next];
    const entryIsSlash = entry !== undefined && "user" in entry && slashAlone(entry.user);
    if (slashAlone(words[index].raw) && !entryIsSlash) continue;
    if (!entry) return false;
    next += 1;
    const inRightPiece = ranges.some(([start, stop]) => at < stop && end > start);
    if (inRightPiece && entry.kind !== "match") return false;
  }
  return next === typed.length;
};

const cheaper = (
  a: { errors: number; unpinned: number },
  b: { errors: number; unpinned: number }
): boolean => a.errors < b.errors || (a.errors === b.errors && a.unpinned < b.unpinned);

/**
 * What a written miss shows: the word-by-word diff of the typed answer,
 * read the way that explains it with the fewest errors. Candidate readings:
 * (a) as one answer, `diffWords` against checkAnswer's `matchedAnswer`;
 * (b) as a list cut at its top-level `,` `;` `/` (splitTopLevel: never
 * inside parentheses or markup, never a `/` between digits; also tried cut at
 * `,` `;` only, so a variant holding a slash can be listed); (c) as (b), each
 * piece also cut at a connector word (« ou », « or », « או », « et »,
 * « and ») standing between two words; (d) for an answer that itself holds
 * a separator or a connector (« que… ou non », a definition with commas),
 * one cut alone, at each separator, then at each connector; (e) for a list
 * typed with spaces only (« aptitude capacitée »), one cut alone at each
 * top-level space between two words. In (b) to (e) each piece is all
 * `match` when it is itself accepted; its diff against its own closest
 * variant when that diff holds only `match` and `misspelled` entries (a
 * misspelling of an answer); an accepted answer `match` and the other words
 * `extra` when its first words, its last words or both are accepted as they
 * stand (« de même que » for « de même »); and otherwise one `extra` per
 * word (not an answer: a right answer with a word left out included, see
 * diffPiece). So a list reading never shows `wrong` or `missing`. A
 * connector that cut two pieces is one `match` of itself, and the entries
 * follow the typing order — one per typed word.
 * (b) to (e) are candidates only when they make two pieces or more, when the
 * card has at least two accepted answers (getAcceptedAnswers: a parenthetical
 * counts with its variants), when the answer has at most
 * MAX_LIST_READING_WORDS words, and when at least one of their pieces is
 * itself, as a whole, an accepted answer: otherwise the typed text is one
 * wrong answer, not a list. The selection, in order: (0) when (b) is a
 * candidate it is the anchor: what stands between two separators and is an
 * accepted answer is right, so a reading — (a) included — that shows a word
 * of such a piece as anything but `match` is out. (1) L is the best of the
 * remaining candidate list readings — the fewest entries that are not
 * `match`, then the fewest of those that are not `misspelled`
 * (readingCost), and on a full tie the earlier in the order above; a reading
 * with no error is never L. (2) With no L, the result is (a). (3) Otherwise
 * (a) is eligible only if it has an error and shows every typed word of an
 * accepted answer L found — a whole piece, or the accepted first or last
 * words of one — as a `match` (keepsRightPieces): a reading that calls a
 * right answer an extra or wrong word does not get to explain the miss, and
 * the result is L. (4) An eligible (a) is the result unless L is strictly
 * cheaper (readingCost), a full tie going to (a). So any answer to a card
 * with one accepted answer reads as (a), and a definition typed with commas
 * or spaces stays one answer unless cutting it is strictly better.
 * A variant never typed is never `missing`: a list need not be complete. A
 * correct answer reads all `match` (a correct list included); an incorrect
 * one never does.
 */
export const diffTypedAnswer = (
  userAnswer: string,
  target: string,
  extra?: string[],
  options?: AnswerCheckOptions
): WordDiff[] => {
  const check = checkAnswer(userAnswer, target, extra, options);
  const whole = diffWords(userAnswer, check.matchedAnswer, options);
  if (check.verdict === "correct") {
    return errorCount(whole) ? typedAsMatches(userAnswer) : whole;
  }

  // The list readings, in order of preference, built only when asked for: a
  // list reading with one error, a misspelling, cannot be beaten by a later
  // one (a miss has at least one error, and a tie goes to the earlier), so
  // the later ones are not built. One that is not a candidate (see diffParts)
  // builds as null. Reading (a) is decided against the best of them, L.
  const readings: Array<() => ListReading | null> = [];
  // A card with one accepted answer: nothing typed is a list of its answers.
  // A long text is not a list of synonyms (MAX_LIST_READING_WORDS).
  const listable =
    readTarget(target, extra).variants.length >= 2 &&
    tokenizeWords(userAnswer).length <= MAX_LIST_READING_WORDS;
  const piecesOf = (separators: string) =>
    splitTopLevel(userAnswer, separators).filter((piece) => tokenizeWords(piece).length);
  const memo: PieceMemo = { accepted: new Map(), pieces: new Map() };
  const asParts = (pieces: string[]) => () =>
    diffParts(pieces.map((piece) => ({ piece })), target, extra, options, memo);
  const listed = listable ? piecesOf(",;/") : [];
  if (listed.length >= 2) readings.push(asParts(listed));
  const listedWithSlashes = listable ? piecesOf(",;") : [];
  if (listedWithSlashes.length >= 2 && listedWithSlashes.length !== listed.length) {
    readings.push(asParts(listedWithSlashes));
  }
  const cut = listable
    ? (listed.length ? listed : [userAnswer]).flatMap((piece) => cutAtConnectors(piece))
    : [];
  if (cut.some((part) => "connector" in part)) {
    readings.push(() => diffParts(cut, target, extra, options, memo));
  }
  // An answer may hold a separator or a connector itself (« que… ou non »,
  // a definition with commas): one cut alone, at each separator, then at
  // each connector, in reading order.
  if (listed.length >= 2) {
    for (const index of topLevelSeparators(userAnswer, ",;/")) {
      const pieces = [userAnswer.slice(0, index), userAnswer.slice(index + 1)].filter(
        (piece) => tokenizeWords(piece).length
      );
      if (pieces.length === 2) readings.push(asParts(pieces));
    }
  }
  const connectors = listable ? connectorsOf(userAnswer) : [];
  if (connectors.length >= 2 || (connectors.length === 1 && listed.length >= 2)) {
    for (const connector of connectors) {
      readings.push(() =>
        diffParts(cutAtConnectors(userAnswer, [connector]), target, extra, options, memo)
      );
    }
  }
  // A list typed with spaces only: one cut alone at each top-level space that
  // opens a run of spaces, outside parentheses and markup.
  if (listable) {
    for (const index of topLevelSeparators(userAnswer, " \t")) {
      if (/\s/u.test(userAnswer[index - 1] ?? " ")) continue;
      const pieces = [userAnswer.slice(0, index), userAnswer.slice(index + 1)].filter(
        (piece) => tokenizeWords(piece).length
      );
      if (pieces.length === 2) readings.push(asParts(pieces));
    }
  }

  // L: strictly cheaper to win (readingCost), so the order above breaks full
  // ties. A reading with no error cannot explain a miss (only an answer whose
  // pieces are each accepted while the whole is not, see readAnswerList,
  // could give one).
  // The anchor is the first reading, the cut at every `,` `;` `/`, when it is
  // a candidate: what the learner typed between two separators and is an
  // accepted answer is right, whatever stands around it, so no other reading
  // may show a word of it as an error.
  let anchor: ListReading | null = null;
  let best: ListReading | null = null;
  let bestCost = { errors: 0, unpinned: 0 };
  for (const [index, read] of readings.entries()) {
    const reading = read();
    if (!reading) continue;
    const cost = readingCost(reading.entries);
    if (!cost.errors) continue;
    if (index === 0 && listed.length >= 2) {
      anchor = reading;
    } else if (anchor && !keepsRightPieces(userAnswer, reading.entries, anchor, true)) {
      continue;
    }
    if (!best || cheaper(cost, bestCost)) {
      best = reading;
      bestCost = cost;
    }
    if (cost.errors === 1 && !cost.unpinned) break;
  }
  const wholeCost = readingCost(whole);
  if (!best) {
    if (wholeCost.errors) return whole;
  } else {
    const eligible =
      wholeCost.errors > 0 &&
      keepsRightPieces(userAnswer, whole, best) &&
      (!anchor || keepsRightPieces(userAnswer, whole, anchor, true));
    return eligible && !cheaper(bestCost, wholeCost) ? whole : best.entries;
  }

  // Only an answer with no word of its own can get here (« ! » for « - »):
  // show it as wrong as a whole.
  const typed = userAnswer.trim();
  return typed
    ? [{ kind: "wrong", user: typed, expected: check.matchedAnswer }]
    : [{ kind: "missing", expected: check.matchedAnswer }];
};

// Character diff of the user's answer against the expected variant. Alignment
// runs on the folded code points (so accents/quotes never count as mistakes)
// while segments carry the raw characters for display — except the letters of
// a ligature that is not matched whole (« œ » against « o »), shown folded, one
// segment each. No segment is ever empty.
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

  // Each step of the alignment, with the character it shows: the typed one,
  // except for a missing character, which only the expected answer has.
  type Step = { kind: DiffSegment["kind"]; entry: FoldedChar; side: "user" | "goal" };
  const steps: Step[] = [];
  let i = user.length;
  let j = goal.length;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      user[i - 1].folded === goal[j - 1].folded &&
      dp[i][j] === dp[i - 1][j - 1]
    ) {
      steps.push({ kind: "match", entry: user[i - 1], side: "user" });
      i -= 1;
      j -= 1;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      steps.push({ kind: "wrong", entry: user[i - 1], side: "user" });
      i -= 1;
      j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      steps.push({ kind: "extra", entry: user[i - 1], side: "user" });
      i -= 1;
    } else {
      steps.push({ kind: "missing", entry: goal[j - 1], side: "goal" });
      j -= 1;
    }
  }
  steps.reverse();

  // A ligature folds to two letters (« œ » → « o », « e »). Matched whole, it
  // is shown once as written; otherwise each of its letters is shown folded,
  // so a missing or extra « e » is never an invisible segment.
  const letterCount = (entries: FoldedChar[]) => {
    const counts = new Map<number, number>();
    for (const entry of entries) counts.set(entry.index, (counts.get(entry.index) ?? 0) + 1);
    return counts;
  };
  const counts = { user: letterCount(user), goal: letterCount(goal) };
  const segments: DiffSegment[] = [];
  for (let start = 0; start < steps.length; ) {
    const { entry, side } = steps[start];
    let end = start + 1;
    while (
      end < steps.length &&
      steps[end].side === side &&
      steps[end].entry.index === entry.index &&
      steps[end].entry.part > steps[end - 1].entry.part
    ) {
      end += 1;
    }
    const run = steps.slice(start, end);
    if ((counts[side].get(entry.index) ?? 1) === 1) {
      run.forEach((step) => segments.push({ char: step.entry.raw, kind: step.kind }));
    } else if (run.length === counts[side].get(entry.index) && run.every((step) => step.kind === "match")) {
      segments.push({ char: entry.raw, kind: "match" });
    } else {
      run.forEach((step) => segments.push({ char: step.entry.folded, kind: step.kind }));
    }
    start = end;
  }

  return segments;
};
