// Content rules of the Hebrew bundle (docs: lib/builtin-catalogue.ts for the
// shape). Each rule is a CHECKER: a pure function of raw bundle entries that
// returns its violations, empty when the content is right. The real bundle is
// run through them by lib/builtin-vocabulary.test.ts; each checker is proved
// there on fixtures (one caught, one passing), since the real bundle has no
// Hebrew yet and would otherwise prove nothing.
//
// Pure and framework-free: relative imports with `.ts`, no JSON, no KaTeX
// (the TeX compiler is passed in), so `node --test` runs it and an authoring
// script could too.
//
//   rule "shape"        `he` blocks hold only what can be localized, as
//                       strings or string lists; a list with a Hebrew version
//                       localizes all its display fields; terms only, never
//                       progress (rule 6 of the plan).
//   rule 1 "content"    every check of the bundle, on the lists as resolved in
//                       the language (distractors, duplicates, blanks, enough
//                       answers, courses, dollars, KaTeX, speech languages…),
//                       and the same kind of question in both languages.
//   rule 2 "french"     no French left in a Hebrew version (formula `\text{}`
//                       included); on a course list, every note and prose
//                       answer (accepted variants included) has Hebrew letters.
//   rule 3 "markup"     formulas, figures and T-accounts identical in both
//                       languages, field by field, as a multiset — only a
//                       French `\text{…}` inside a formula is translated;
//                       code keeps its functions, references and punctuation,
//                       its argument names and texts are translated.
//   rule 4 "synonyms"   on a course list, no Hebrew prose answer written for
//                       the Hebrew version splits into « synonyms » (they go
//                       to `altAnswers`); the gloss of an exam word may list
//                       its meanings, as the French one does.
//   rule "exam"         an exam exists in a language only if ALL its lists do.

import {
  LOCALIZED_LIST_FIELDS,
  LOCALIZED_TERM_FIELDS,
  hasLocaleVersion,
  resolveBuiltinEntry,
  type BuiltinTerm,
  type BuiltinVocabularyEntry
} from "./builtin-catalogue.ts";
import type { Locale } from "./locale.ts";
import { isClozeText } from "./cloze.ts";
import { normalizeCourse } from "./courses.ts";
import { isExamId, EXAM_IDS } from "./exams.ts";
import { authoredDistractors, hasAuthoredOptions, isRestatementItem } from "./quiz-options.ts";
import { hasRichMarkup, parseRichText, withoutRichSegments } from "./rich-text.ts";
import { synonymSegments } from "./answer-matching.ts";
import { resolveSpeechLangs } from "./speech.ts";

export type BundleRule =
  | "shape"
  | "content"
  | "french"
  | "hebrew"
  | "markup"
  | "synonyms"
  | "exam";

export interface BundleViolation {
  rule: BundleRule;
  /** A sub-check of the rule (« distractors », « duplicates »…). */
  check: string;
  /** Where: list id, card, field. */
  where: string;
  message: string;
}

/** Compiles one TeX formula; throws when it does not (KaTeX, throwOnError). */
export type TexCompiler = (tex: string) => void;

const violation = (
  rule: BundleRule,
  check: string,
  where: string,
  message: string
): BundleViolation => ({ rule, check, where, message });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const termsOf = (entry: BuiltinVocabularyEntry): BuiltinTerm[] =>
  Array.isArray(entry.terms) ? entry.terms : [];

const cardWhere = (entry: BuiltinVocabularyEntry, index: number, field?: string) =>
  `${entry.id} / carte ${index + 1}${field ? ` / ${field}` : ""}`;

/** The lists that have a version in `locale` (all of them in French). */
const translatedEntries = (
  entries: readonly BuiltinVocabularyEntry[],
  locale: Locale = "he"
) => entries.filter((entry) => hasLocaleVersion(entry, locale));

const SCALAR_FIELDS = ["word", "translation", "note", "example"] as const;
const LIST_FIELDS = ["altAnswers", "distractors"] as const;

/** Every text of a resolved card, with its field name (lists element by element). */
const cardTexts = (term: BuiltinTerm): Array<{ field: string; value: string }> => [
  ...SCALAR_FIELDS.flatMap((field) =>
    typeof term[field] === "string" ? [{ field, value: term[field] as string }] : []
  ),
  ...LIST_FIELDS.flatMap((field) =>
    Array.isArray(term[field])
      ? (term[field] as unknown[]).flatMap((value, index) =>
          typeof value === "string" ? [{ field: `${field}[${index}]`, value }] : []
        )
      : []
  )
];

const HEBREW_LETTER = /\p{Script=Hebrew}/u;
const LETTER = /\p{L}/u;

/** The text of `value` outside math, code, figures and T-accounts. */
const proseOf = (value: string) => withoutRichSegments(value);

const isProse = (value: string) => LETTER.test(proseOf(value));

/** `\text{…}` and its variants inside a formula: words, not maths. */
const TEX_TEXT = /\\text(?:rm|it|bf|sf|tt|normal|up)?\{([^{}]*)\}/g;

/** The words written inside the formulas of `value` (`\text{fréquence}`). */
const mathTextOf = (value: string): string[] =>
  parseRichText(value)
    .filter((segment) => segment.kind === "math")
    .flatMap((segment) => [...segment.value.matchAll(TEX_TEXT)].map((match) => match[1]));

/** A formula with the words of its `\text{…}` blanked out: its structure. */
const withoutTexText = (tex: string) =>
  tex.replace(TEX_TEXT, (match, words: string) => match.slice(0, match.length - words.length - 1) + "…}");

// ---------------------------------------------------------------------------
// rule "shape" — the `he` blocks themselves (rule 6 of the plan included)

const PROGRESS_FIELDS = [
  "status",
  "attempts",
  "correctCount",
  "wrongCount",
  "correctStreak",
  "wrongStreak",
  "box",
  "dueAt",
  "stability",
  "difficulty",
  "lastTestedAt",
  "lastWrongAt"
];

/** Fields a Hebrew block may set but never remove (they are required). */
const REQUIRED_TERM_FIELDS = new Set(["word", "translation"]);

/** Term fields that are lists of texts; every other field is one text. */
const TERM_LIST_FIELDS: ReadonlySet<string> = new Set(LIST_FIELDS);

/** Course names that stay in Latin letters in Hebrew: product names. */
const LATIN_COURSE_NAMES: ReadonlySet<string> = new Set(["Excel"]);
const LATIN_LETTER = /\p{Script=Latin}/u;

const checkBlockValues = (
  block: Record<string, unknown>,
  allowed: readonly string[],
  required: ReadonlySet<string>,
  where: string,
  listFields: ReadonlySet<string> = new Set()
): BundleViolation[] => {
  const out: BundleViolation[] = [];
  for (const [key, value] of Object.entries(block)) {
    if (!allowed.includes(key)) {
      out.push(
        violation(
          "shape",
          "unknown-field",
          `${where} / he.${key}`,
          `« ${key} » cannot be localized (allowed: ${allowed.join(", ")})`
        )
      );
      continue;
    }
    const isText = typeof value === "string";
    const isTextList =
      Array.isArray(value) && value.every((element) => typeof element === "string");
    // One type per field: a text given as a list is dropped without a word
    // by the runtime (normalizeContentFields), a list given as a text too.
    const wantsList = listFields.has(key);
    if (wantsList ? !isTextList : !isText) {
      out.push(
        violation(
          "shape",
          "value-type",
          `${where} / he.${key}`,
          wantsList ? "must be a list of strings" : "must be a string"
        )
      );
      continue;
    }
    if (required.has(key) && (value === "" || (Array.isArray(value) && !value.length))) {
      out.push(
        violation("shape", "removed-required", `${where} / he.${key}`, `« ${key} » cannot be removed`)
      );
    }
    if (isText && value !== "" && value !== value.trim()) {
      out.push(violation("shape", "untrimmed", `${where} / he.${key}`, "leading or trailing spaces"));
    }
  }
  return out;
};

/**
 * The `he` blocks hold only localizable fields, as strings or string lists;
 * word, translation and title are never removed, nor a course or a language
 * the French list has; a list with a Hebrew version
 * localizes every display field it has (title, course, language) and its
 * title is Hebrew; a term block only in a list that has a Hebrew version;
 * `terms` only, and no progress anywhere (rule 6).
 */
export const checkTranslationShape = (
  entries: readonly BuiltinVocabularyEntry[]
): BundleViolation[] => {
  const out: BundleViolation[] = [];
  for (const entry of entries) {
    const raw = entry as unknown as Record<string, unknown>;
    if ("items" in raw || "testHistory" in raw || !Array.isArray(raw.terms)) {
      out.push(violation("shape", "terms-only", entry.id, 'use "terms" (content only), never "items" or "testHistory"'));
    }
    const listBlock = raw.he;
    if (listBlock !== undefined && !isRecord(listBlock)) {
      out.push(violation("shape", "value-type", `${entry.id} / he`, "must be an object"));
    }
    const listHasVersion = isRecord(listBlock);
    if (isRecord(listBlock)) {
      // The title always; the course and the language whenever the French
      // list has one (« "" » would drop a course list from its course group,
      // or a list's voices, in Hebrew only).
      const requiredListFields = new Set<string>(["title"]);
      for (const field of LOCALIZED_LIST_FIELDS) {
        if (typeof raw[field] === "string" && raw[field] !== "") {
          requiredListFields.add(field);
        }
      }
      out.push(
        ...checkBlockValues(listBlock, LOCALIZED_LIST_FIELDS, requiredListFields, entry.id)
      );
      for (const field of LOCALIZED_LIST_FIELDS) {
        if (typeof raw[field] === "string" && raw[field] !== "" && !(field in listBlock)) {
          out.push(
            violation("shape", "list-field-missing", `${entry.id} / he.${field}`, `the Hebrew version must set « ${field} » too`)
          );
        }
      }
      if (typeof listBlock.title === "string" && !HEBREW_LETTER.test(listBlock.title)) {
        out.push(violation("shape", "title-not-hebrew", `${entry.id} / he.title`, "the Hebrew title has no Hebrew letter"));
      }
      if (typeof listBlock.course === "string" && listBlock.course !== "" &&
          normalizeCourse(listBlock.course) !== listBlock.course) {
        out.push(violation("shape", "course-not-normalized", `${entry.id} / he.course`, "not normalized"));
      }
      // A French course or language without an accent (« Statistiques »,
      // « Anglais ») is invisible to rule 2: ask for Hebrew outright.
      if (typeof listBlock.course === "string" && listBlock.course !== "" &&
          !HEBREW_LETTER.test(listBlock.course) && !LATIN_COURSE_NAMES.has(listBlock.course)) {
        out.push(violation("shape", "course-not-hebrew", `${entry.id} / he.course`, "the Hebrew course has no Hebrew letter"));
      }
      if (typeof listBlock.language === "string" && LATIN_LETTER.test(listBlock.language)) {
        out.push(violation("shape", "language-not-hebrew", `${entry.id} / he.language`, "write the languages in Hebrew (« אנגלית / עברית »)"));
      }
    }
    termsOf(entry).forEach((term, index) => {
      const where = cardWhere(entry, index);
      const termRaw = term as unknown as Record<string, unknown>;
      for (const field of PROGRESS_FIELDS) {
        if (field in termRaw) {
          out.push(violation("shape", "progress", where, `a bundled term must not carry « ${field} »`));
        }
      }
      const block = termRaw.he;
      if (block === undefined) {
        return;
      }
      if (!isRecord(block)) {
        out.push(violation("shape", "value-type", `${where} / he`, "must be an object"));
        return;
      }
      if (!listHasVersion) {
        out.push(
          violation("shape", "term-without-list", `${where} / he`, "a term has a Hebrew block but its list has none: the list is not shown in Hebrew")
        );
      }
      out.push(
        ...checkBlockValues(block, LOCALIZED_TERM_FIELDS, REQUIRED_TERM_FIELDS, where, TERM_LIST_FIELDS)
      );
    });
  }
  return out;
};

// ---------------------------------------------------------------------------
// rule 1 "content" — the bundle's checks on the lists as resolved in a language

/**
 * The checks of rule 1, by name. lib/builtin-vocabulary.test.ts maps each of
 * its own bundle tests to one of these (or says why the language cannot
 * change it), so a bundle test added there without a Hebrew mirror fails.
 */
export const RESOLVED_CONTENT_CHECKS = [
  "title",
  "min-terms",
  "course",
  "speech",
  "empty",
  "distractors",
  "restatement",
  "duplicates",
  "blanks",
  "question-type",
  "dollars",
  "katex",
  "distinct-answers",
  "markup-min-cards",
  "formula-names-term"
] as const;

const BLANK_RUN = /_{2,}/g;
const blankRuns = (text: string) => text.match(BLANK_RUN)?.length ?? 0;

const LEFT_HAND_TEXT = /\\text\{([^{}]*)\}/g;
const wordsOf = (text: string): string[] =>
  text.normalize("NFC").toLowerCase().match(/\p{L}{3,}/gu) ?? [];

/**
 * The `\text{…}` on the left of a formula's first `=` that repeats a word of
 * the card's other side, or null. « הון עצמי » → « $\text{הון עצמי} =
 * \text{נכסים} - \text{התחייבויות}$ » gives its answer away twice: among
 * four formulas the right one is the one that opens with the question, and
 * the reverse question shows the term it asks for. Such a formula is written
 * without its left-hand side (« $= \text{נכסים} - \text{התחייבויות}$ »; the
 * `=` stays on a formula of Hebrew words, which KaTeX lays out left to right,
 * so that a difference is not read backwards). Symbols are not looked at:
 * « $MC(1) = AVC(1)$ » is a relation between two things the question names.
 */
export const termNamedByFormula = (word: string, translation: string): string | null => {
  const math = parseRichText(translation).find((segment) => segment.kind === "math");
  if (!math) {
    return null;
  }
  const equals = math.value.indexOf("=");
  if (equals <= 0) {
    return null;
  }
  const asked = new Set(wordsOf(withoutRichSegments(word)));
  for (const match of math.value.slice(0, equals).matchAll(LEFT_HAND_TEXT)) {
    if (wordsOf(match[1]).some((part) => asked.has(part))) {
      return match[1];
    }
  }
  return null;
};

/**
 * Every check the bundle tests apply to the French entries, applied to the
 * entries resolved in `locale`. Pass the French entries as `entries`: they
 * are resolved here, and the French version is the reference of the checks
 * that compare (blanks, speech languages). `compileTex` (KaTeX) checks the
 * formulas when given.
 */
export const checkResolvedContent = (
  entries: readonly BuiltinVocabularyEntry[],
  locale: Locale,
  options: { compileTex?: TexCompiler } = {}
): BundleViolation[] => {
  const out: BundleViolation[] = [];
  const fail = (check: string, where: string, message: string) =>
    out.push(violation("content", check, where, message));

  for (const french of entries) {
    const entry = resolveBuiltinEntry(french, locale);
    const terms = termsOf(entry);
    const frenchTerms = termsOf(french);

    if (typeof entry.title !== "string" || !entry.title.trim()) {
      fail("title", entry.id, "a list needs a title");
    }
    if (terms.length < 4) {
      fail("min-terms", entry.id, `${terms.length} cards; a list needs at least 4`);
    }

    // Courses: clean, and only on personal lists.
    if ("course" in entry) {
      if (entry.exam !== null) {
        fail("course", entry.id, "a course on an exam list");
      }
      if (normalizeCourse(entry.course) !== entry.course) {
        fail("course", entry.id, `course not normalized: "${String(entry.course)}"`);
      }
    }

    // Speech: the language name resolves to at least the sides the French
    // name resolves to, so the Hebrew-labelled list is read with a voice.
    const frenchSpeech = resolveSpeechLangs(french.language);
    const speech = resolveSpeechLangs(entry.language);
    for (const side of ["word", "translation"] as const) {
      if (frenchSpeech[side] && !speech[side]) {
        fail("speech", entry.id, `the language « ${String(entry.language)} » has no ${side} voice`);
      }
    }

    const words = new Set<string>();
    const translations = new Set<string>();
    const answers = new Set<string>();
    let marked = false;

    terms.forEach((term, index) => {
      const where = cardWhere(entry, index);
      const card = {
        word: typeof term.word === "string" ? term.word : "",
        translation: typeof term.translation === "string" ? term.translation : "",
        ...(Array.isArray(term.distractors) ? { distractors: term.distractors.map(String) } : {})
      };

      if (!card.word.trim() || !card.translation.trim()) {
        fail("empty", where, "word and translation must not be empty");
      }

      // A formula never opens with the term it is the answer to.
      const named = termNamedByFormula(card.word, card.translation);
      if (named) {
        fail(
          "formula-names-term",
          where,
          `the formula opens with « ${named} », which the other side of the card already says: write it without its left-hand side`
        );
      }

      // Hand-written distractors: 3 or more, distinct, never the answer.
      if (term.distractors !== undefined) {
        const usable = authoredDistractors(card);
        if (usable.length < 3) {
          fail("distractors", where, "needs at least 3 usable distractors");
        }
        if (usable.length !== (term.distractors ?? []).length) {
          fail("distractors", where, "a distractor is blank, a (folded) duplicate, or equals the answer");
        }
      }

      // Authored non-cloze cards: restatement lists, or course lists.
      const nonClozeWithDistractors =
        term.distractors !== undefined && !isClozeText(card.translation);
      if (entry.exam !== null && (nonClozeWithDistractors || isRestatementItem(card)) &&
          entry.section !== "restatement") {
        fail("restatement", where, "restatement-shaped card outside a restatement list");
      }
      if (entry.section === "restatement" && !isRestatementItem(card)) {
        fail("restatement", where, "not a restatement card (non-cloze, 3+ usable distractors)");
      }

      // No word and no translation twice in a list (a question with traps of
      // a course list may share its answer, never its prompt).
      const sharedAnswer = entry.exam === null && isRestatementItem(card);
      if (!sharedAnswer && words.has(card.word)) {
        fail("duplicates", where, `duplicate word « ${card.word} »`);
      }
      if (translations.has(card.translation)) {
        fail("duplicates", where, `duplicate translation « ${card.translation} »`);
      }
      words.add(card.word);
      translations.add(card.translation);
      answers.add(card.translation);

      // A gap-fill stays a gap-fill (one blank), anything else has none.
      const frenchTerm = frenchTerms[index];
      const frenchBlanks =
        frenchTerm && typeof frenchTerm.translation === "string"
          ? blankRuns(frenchTerm.translation)
          : 0;
      if (blankRuns(card.translation) !== frenchBlanks) {
        fail("blanks", where, `${blankRuns(card.translation)} blank runs, the French card has ${frenchBlanks}`);
      }

      // The same kind of question in both languages: a `he` block that drops
      // the traps (« distractors: [] ») would turn a question with traps into
      // a written one — whose answer « ח: קופה / ז: הון » splits on « / »,
      // so half an entry is graded right — and three traps added in Hebrew
      // only would make a plain card choice-only in one language.
      if (frenchTerm) {
        const frenchCard = {
          word: typeof frenchTerm.word === "string" ? frenchTerm.word : "",
          translation: typeof frenchTerm.translation === "string" ? frenchTerm.translation : "",
          ...(Array.isArray(frenchTerm.distractors)
            ? { distractors: frenchTerm.distractors.map(String) }
            : {})
        };
        const kinds: Array<[string, (value: typeof card) => boolean]> = [
          ["hand-written options", (value) => hasAuthoredOptions(value)],
          ["gap-fill", (value) => isClozeText(value.translation)],
          ["restatement", (value) => isRestatementItem(value)]
        ];
        for (const [kind, is] of kinds) {
          if (is(card) !== is(frenchCard)) {
            fail(
              "question-type",
              where,
              `${is(card) ? "is" : "is not"} a ${kind} card in ${locale}, ${is(frenchCard) ? "is" : "is not"} in French`
            );
          }
        }
      }

      for (const { field, value } of cardTexts(term)) {
        const fieldWhere = `${where} / ${field}`;
        const segments = parseRichText(value);
        if (segments.some((segment) => segment.kind !== "text")) {
          marked = true;
        }
        // Every `$` is escaped or part of a parsed math segment.
        let outside = "";
        let cursor = 0;
        for (const segment of segments) {
          if (segment.kind === "text") continue;
          outside += value.slice(cursor, segment.start);
          cursor = segment.end;
        }
        outside += value.slice(cursor);
        if (/(^|[^\\])\$/.test(outside)) {
          fail("dollars", fieldWhere, 'unmatched or unparsed "$"');
        }
        if (options.compileTex) {
          for (const segment of segments) {
            if (segment.kind !== "math") continue;
            try {
              options.compileTex(segment.value);
            } catch {
              fail("katex", fieldWhere, `invalid LaTeX « ${segment.value} »`);
            }
          }
        }
      }
    });

    if (answers.size < 4) {
      fail("distinct-answers", entry.id, `${answers.size} distinct answers; choice modes need 4`);
    }
    if (marked && terms.length < 4) {
      fail("markup-min-cards", entry.id, "a list with markup needs at least 4 cards");
    }
  }
  return out;
};

// ---------------------------------------------------------------------------
// rule 2 "french" — no French in a Hebrew version

/**
 * French evidence, looked for in prose only (outside `$…$`, code and
 * `[[…]]`): letters only French uses here (é è ê à ù ç ô î û œ…), an elided
 * article or pronoun (« l’ », « d’ », « qu’ »…), or a French function word
 * (« le », « des », « pour »…). NOT « Latin letters »: the English of AMIRNET
 * and the code of Excel are full of them, and none of these words occurs in
 * the bundle's English (checked when the list was written).
 */
const FRENCH_LETTERS = /[àâäéèêëîïôöùûüÿçœæ]/iu;
const FRENCH_ELISION = /(?<![\p{L}\p{N}])(?:l|d|j|m|n|s|t|c|qu|jusqu|lorsqu|puisqu)['’](?=\p{L})/iu;
export const FRENCH_FUNCTION_WORDS = [
  "le", "la", "les", "de", "des", "du", "un", "une", "et", "est", "en", "au", "aux",
  "dans", "pour", "par", "sur", "avec", "sans", "entre", "selon", "qui", "que",
  "ce", "ces", "cette", "sont", "pas", "mais", "ou", "donc", "comme", "leur",
  "nous", "lorsque"
] as const;
const FRENCH_WORD = new RegExp(
  `(?<![\\p{L}\\p{N}'’])(?:${FRENCH_FUNCTION_WORDS.join("|")})(?![\\p{L}\\p{N}'’])`,
  "iu"
);

/**
 * The first piece of French found in `text`'s prose, or null.
 * `functionWords: false` looks for accents and elisions only: for the English
 * side of an exam list (« pour » is an English verb too).
 */
export const findFrench = (
  text: string,
  options: { functionWords?: boolean } = {}
): string | null => {
  const prose = proseOf(text);
  return (
    prose.match(FRENCH_LETTERS)?.[0] ??
    prose.match(FRENCH_ELISION)?.[0] ??
    (options.functionWords === false ? null : prose.match(FRENCH_WORD)?.[0]) ??
    null
  );
};

/**
 * The French argument names of the bundle's Excel code (« =SUMIF(plage,
 * critère) »): none has an accent the detector could see, so they are listed.
 * The Hebrew version writes Excel's own English names (« range, criteria »).
 */
export const FRENCH_CODE_WORDS = [
  "nombre", "plage", "diviseur", "logique", "valeur", "vrai", "faux", "critere",
  "somme", "moyenne", "texte", "depart"
] as const;
const FRENCH_CODE_WORD = new RegExp(
  `(?<![\\p{L}])(?:${FRENCH_CODE_WORDS.join("|")})(?![\\p{L}])`,
  "iu"
);
const foldAccents = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** The first piece of French in the code of `value` (« `=MAX(plage)` »), or null. */
export const findFrenchInCode = (value: string): string | null => {
  for (const segment of parseRichText(value)) {
    if (segment.kind !== "code") continue;
    // « valeur_si_vrai », « nombre1 »: names are split on « _ » and digits.
    const code = segment.value.replace(/[_\d]+/g, " ");
    const found = code.match(FRENCH_LETTERS)?.[0] ?? foldAccents(code).match(FRENCH_CODE_WORD)?.[0];
    if (found) return found;
  }
  return null;
};

/**
 * Lists with a Hebrew version: no French in any text of the Hebrew version
 * (title, course, language, every card field). Plus the positive rule — the
 * fields the French version writes in French must hold Hebrew letters
 * whenever they hold prose, which also catches a French word the detector
 * cannot see (« travail »):
 * - on a course list (no exam): every note, example, translation and
 *   accepted variant (`altAnswers`), and on a card with hand-written traps
 *   its answer and its traps;
 * - on an exam list: every note, and the translation and accepted variants
 *   of every card that is not an English sentence (gap-fill or restatement).
 * The words of a formula (`$\text{…}$`) are looked at too, and the argument
 * names and texts of a piece of code (`=IF(A1>=10, "Validé", …)`).
 */
export const checkNoFrench = (
  entries: readonly BuiltinVocabularyEntry[]
): BundleViolation[] => {
  const out: BundleViolation[] = [];
  for (const french of translatedEntries(entries)) {
    const entry = resolveBuiltinEntry(french, "he");
    for (const field of LOCALIZED_LIST_FIELDS) {
      const value = entry[field];
      const found = typeof value === "string" ? findFrench(value) : null;
      if (found) {
        out.push(violation("french", "french-text", `${entry.id} / ${field}`, `French « ${found} » in « ${value} »`));
      }
    }
    termsOf(entry).forEach((term, index) => {
      const sentence =
        isClozeText(term.translation) ||
        isRestatementItem({
          word: term.word,
          translation: term.translation,
          ...(term.distractors ? { distractors: term.distractors } : {})
        });
      for (const { field, value } of cardTexts(term)) {
        // The English side of an exam list (the word, its traps, a gap-fill
        // or restatement sentence) is checked for accents and elisions only:
        // an English word can be a French function word. (`altAnswers` are
        // variants of the translation side: checked in full.)
        const base = field.replace(/\[\d+\]$/, "");
        const englishSide =
          entry.exam !== null &&
          (base === "word" ||
            base === "distractors" ||
            (base === "translation" && sentence));
        const found =
          findFrench(value, { functionWords: !englishSide }) ??
          // A formula's words (`\text{fréquence}`) are prose too: rule 3
          // lets them, and only them, be translated.
          findFrench(mathTextOf(value).join(" · "), { functionWords: !englishSide }) ??
          // And so are the argument names and the texts of a piece of code.
          findFrenchInCode(value);
        if (found) {
          out.push(
            violation("french", "french-text", cardWhere(entry, index, field), `French « ${found} » in « ${value} »`)
          );
        }
      }
      const card = {
        word: term.word,
        translation: term.translation,
        ...(term.distractors ? { distractors: term.distractors } : {})
      };
      const courseList = entry.exam === null;
      const authored = hasAuthoredOptions(card);
      const sentenceCard = isClozeText(card.translation) || isRestatementItem(card);
      for (const { field, value } of cardTexts(term)) {
        const base = field.replace(/\[\d+\]$/, "");
        // `altAnswers` are variants of the translation side (QuizRunner's
        // `altAnswersFor`): Hebrew wherever the translation must be.
        const translationSide = base === "translation" || base === "altAnswers";
        const mustBeHebrew = courseList
          ? base === "note" ||
            base === "example" ||
            translationSide ||
            (authored && (base === "word" || base === "distractors"))
          : base === "note" || (translationSide && !sentenceCard);
        if (mustBeHebrew && isProse(value) && !HEBREW_LETTER.test(proseOf(value))) {
          out.push(
            violation("hebrew", "no-hebrew", cardWhere(entry, index, field), `no Hebrew letter in « ${value} »`)
          );
        }
      }
    });
  }
  return out;
};

// ---------------------------------------------------------------------------
// rule 3 "markup" — formulas, figures, T-accounts identical in both languages

/**
 * A piece of code with its argument names and its texts blanked out: what is
 * left — functions (capitals), references, numbers, punctuation — is the same
 * in every language (« =SUMIF(plage, critère) » and « =SUMIF(range, criteria) »
 * are both « =SUMIF(…, …) »).
 */
const codeStructure = (code: string) =>
  code
    .replace(/"[^"]*\p{L}[^"]*"/gu, '"…"')
    .replace(/(?<![\p{L}\p{N}_])\p{Ll}[\p{L}\p{N}_]*/gu, "…");

/**
 * A French decimal comma of a formula (`$0{,}75$`) as the Hebrew version writes
 * it (`$0.75$`): the one number convention that differs between the two.
 */
const withDecimalPoint = (tex: string) => tex.replace(/(?<=\d)\{,\}(?=\d)/g, ".");

/**
 * The markup of a field (math, code, figures, T-accounts), as written — or,
 * with `structure`, with the words of each formula's `\text{…}` and the
 * argument names and texts of each piece of code blanked out.
 */
const markupOf = (
  value: unknown,
  options: { structure?: boolean; french?: boolean } = {}
): string[] => {
  const values = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return values.flatMap((text) =>
    typeof text === "string"
      ? parseRichText(text)
          .filter((segment) => segment.kind !== "text")
          .map((segment) => {
            const written = text.slice(segment.start, segment.end);
            const source =
              options.french && segment.kind === "math" ? withDecimalPoint(written) : written;
            if (!options.structure) return `${segment.kind}:${source}`;
            return `${segment.kind}:${
              segment.kind === "math"
                ? withoutTexText(source)
                : segment.kind === "code"
                  ? codeStructure(source)
                  : source
            }`;
          })
      : []
  );
};

/**
 * The French markup the Hebrew version must hold VERBATIM: everything except
 * a formula with French words in a `\text{…}` (« \text{fréquence} ») and a
 * piece of code with French in it (« =MAX(plage) »), whose words are
 * translated (rule 2 then checks they are no longer French).
 */
const verbatimMarkupOf = (value: unknown): string[] => {
  const values = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return values.flatMap((text) =>
    typeof text === "string"
      ? parseRichText(text)
          .filter(
            (segment) =>
              segment.kind !== "text" &&
              !(segment.kind === "math" &&
                [...segment.value.matchAll(TEX_TEXT)].some((match) => findFrench(match[1]))) &&
              !(segment.kind === "code" &&
                findFrenchInCode(text.slice(segment.start, segment.end)))
          )
          .map((segment) => {
            const written = text.slice(segment.start, segment.end);
            return `${segment.kind}:${segment.kind === "math" ? withDecimalPoint(written) : written}`;
          })
      : []
  );
};

const multisetDiff = (a: string[], b: string[]) => {
  const counts = new Map<string, number>();
  for (const value of a) counts.set(value, (counts.get(value) ?? 0) + 1);
  for (const value of b) counts.set(value, (counts.get(value) ?? 0) - 1);
  return {
    missing: [...counts].filter(([, n]) => n > 0).map(([value]) => value),
    added: [...counts].filter(([, n]) => n < 0).map(([value]) => value)
  };
};

/**
 * Field by field, the Hebrew version holds exactly the French markup — same
 * `$…$`, code, `[[fig:…]]` and `[[T:…]]`, as a multiset: the order may follow
 * the Hebrew sentence, but nothing is added and nothing removed. (A French
 * answer without markup that gained some would become multiple choice in one
 * language only.) One exception: the French words of a formula's `\text{…}`
 * (« $d = \dfrac{\text{fréquence}}{…}$ ») are translated — the formula keeps
 * its structure; a formula with no French words (`\text{חובה}`) stays exactly
 * as written. (Within a formula that has French words, its Hebrew `\text{…}`
 * are compared by structure only.) Code likewise: a piece with French
 * argument names or texts (« =MAX(plage) », « "Validé" ») keeps its functions,
 * references and punctuation and has its words translated; a piece with none
 * (« =SUM(A1:A10) ») stays exactly as written. A decimal is written the way
 * each language does: `0{,}5` in French is `0.5` in Hebrew.
 */
export const checkMarkupParity = (
  entries: readonly BuiltinVocabularyEntry[]
): BundleViolation[] => {
  const out: BundleViolation[] = [];
  const report = (where: string, missing: string[], added: string[]) =>
    out.push(
      violation(
        "markup",
        "markup-differs",
        where,
        [
          missing.length ? `missing ${missing.join(" ")}` : "",
          added.length ? `added ${added.join(" ")}` : ""
        ].filter(Boolean).join("; ")
      )
    );
  for (const french of translatedEntries(entries)) {
    const hebrew = resolveBuiltinEntry(french, "he");
    const hebrewTerms = termsOf(hebrew);
    termsOf(french).forEach((term, index) => {
      const hebrewTerm = hebrewTerms[index];
      for (const field of [...SCALAR_FIELDS, ...LIST_FIELDS]) {
        const where = cardWhere(french, index, field);
        // The structure: the same formulas, words of `\text{…}` aside.
        const structure = multisetDiff(
          markupOf(term[field], { structure: true, french: true }),
          markupOf(hebrewTerm?.[field], { structure: true })
        );
        if (structure.missing.length || structure.added.length) {
          report(where, structure.missing, structure.added);
          continue;
        }
        // The rest verbatim: only French words may have changed.
        const verbatim = multisetDiff(
          verbatimMarkupOf(term[field]),
          markupOf(hebrewTerm?.[field])
        ).missing;
        if (verbatim.length) {
          report(where, verbatim, []);
        }
      }
    });
  }
  return out;
};

// ---------------------------------------------------------------------------
// rule 4 "synonyms" — a Hebrew prose answer is one answer

/**
 * On a COURSE list, every Hebrew prose answer written for the Hebrew version
 * (translation, word, accepted variants) is ONE answer for the written
 * checker: `synonymSegments` returns a single piece. Hebrew is far shorter
 * than French, so « הכנסה שווה להוצאה, אין רווח ואין הפסד » would accept « אין
 * רווח ואין הפסד » alone — and a definition « ההון שנשאר אחרי החובות, לפי המאזן »
 * would do the same even where the French card lists synonyms (« Capitaux
 * propres, fonds propres »). So no exemption for the French convention there:
 * a synonym goes to `altAnswers`, one variant per entry, and enumerations are
 * written with « · ».
 *
 * On an EXAM list the translation of a word is a gloss, not a definition, and
 * it lists the word's meanings on purpose (« ability → capacité, aptitude »:
 * 134 of the 254 AMIRNET words): the Hebrew one may too (« יכולת, כישרון »),
 * so the learner sees every meaning and any of them is accepted, as in
 * French. Its accepted variants are still one answer each.
 *
 * Left alone everywhere: a value the Hebrew version inherits unchanged from
 * the French card (« נכס / נכסים », the Hebrew word of a course card — graded
 * the same in both languages already), and an answer with a formula, code or
 * a drawing (always multiple choice: the written checker never sees it).
 */
export const checkSingleAnswer = (
  entries: readonly BuiltinVocabularyEntry[]
): BundleViolation[] => {
  const out: BundleViolation[] = [];
  for (const french of translatedEntries(entries)) {
    const hebrew = resolveBuiltinEntry(french, "he");
    const hebrewTerms = termsOf(hebrew);
    termsOf(french).forEach((term, index) => {
      const hebrewTerm = hebrewTerms[index];
      if (!hebrewTerm) return;
      const frenchAlt = new Set(Array.isArray(term.altAnswers) ? term.altAnswers : []);
      const hebrewAlt: unknown[] = Array.isArray(hebrewTerm.altAnswers) ? hebrewTerm.altAnswers : [];
      const gloss = french.exam !== null;
      const pairs: Array<{ field: string; exempt: boolean; he: unknown }> = [
        { field: "word", exempt: hebrewTerm.word === term.word, he: hebrewTerm.word },
        {
          field: "translation",
          exempt: gloss || hebrewTerm.translation === term.translation,
          he: hebrewTerm.translation
        },
        ...hebrewAlt.map((value, at) => ({
          field: `altAnswers[${at}]`,
          exempt: frenchAlt.has(value as string),
          he: value
        }))
      ];
      for (const { field, exempt, he } of pairs) {
        if (
          exempt ||
          typeof he !== "string" ||
          hasRichMarkup(he) ||
          !isProse(he) ||
          !HEBREW_LETTER.test(proseOf(he))
        ) {
          continue;
        }
        const pieces = synonymSegments(he);
        if (pieces.length > 1) {
          out.push(
            violation(
              "synonyms",
              "splits",
              cardWhere(french, index, field),
              `« ${he} » splits into ${pieces.length} accepted answers: ${pieces.map((piece) => `« ${piece.trim()} »`).join(", ")} — write one answer, synonyms in altAnswers`
            )
          );
        }
      }
    });
  }
  return out;
};

// ---------------------------------------------------------------------------
// rule "exam" — an exam exists in a language only if all its lists do

/**
 * For each exam, its bundled lists have a Hebrew version all or none. Half an
 * exam would make a Hebrew mock exam ask French questions — and filtering the
 * draw instead would break the round-robin deal that keeps the three mocks
 * disjoint (lib/mock-exams.ts).
 */
export const checkExamCompleteness = (
  entries: readonly BuiltinVocabularyEntry[],
  locale: Locale = "he"
): BundleViolation[] =>
  EXAM_IDS.flatMap((exam) => {
    const lists = entries.filter((entry) => isExamId(entry.exam) && entry.exam === exam);
    const translated = lists.filter((entry) => hasLocaleVersion(entry, locale));
    return translated.length && translated.length !== lists.length
      ? [
          violation(
            "exam",
            "partial-exam",
            exam,
            `${translated.length} of ${lists.length} ${exam} lists have a ${locale} version; missing: ${lists
              .filter((entry) => !hasLocaleVersion(entry, locale))
              .map((entry) => entry.id)
              .join(", ")}`
          )
        ]
      : [];
  });

/** Every rule at once, on the French entries (as the data file holds them). */
export const checkHebrewBundle = (
  entries: readonly BuiltinVocabularyEntry[],
  options: { compileTex?: TexCompiler } = {}
): BundleViolation[] => [
  ...checkTranslationShape(entries),
  ...checkResolvedContent(entries, "he", options),
  ...checkNoFrench(entries),
  ...checkMarkupParity(entries),
  ...checkSingleAnswer(entries),
  ...checkExamCompleteness(entries)
];

/** One line per violation, for an assertion message. */
export const formatViolations = (violations: readonly BundleViolation[]): string =>
  violations
    .map((entry) => `[${entry.rule}/${entry.check}] ${entry.where}: ${entry.message}`)
    .join("\n");
