// Reads the model's answer and decides whether a student may see it. Pure.
//
// Refusal is the default: an explanation is shown only when every check below
// passes, and « Pas d'explication fiable » costs less than a wrong rule. What
// no check here can see is whether the sentence is true.

import { foldAnswer } from "../answer-matching.ts";
import { parseRichText } from "../rich-text.ts";
import {
  MAX_TIP_WORDS,
  MAX_WHY_WORDS,
  verdictsFor,
  type CoachRequest,
  type CoachVerdict
} from "./prompt.ts";
import type { CoachExplanation } from "./store.ts";

export type CheckRefusal =
  | "format"
  | "verdict"
  | "length"
  | "link"
  | "number"
  | "formula"
  | "claim"
  | "language"
  | "tone"
  | "repeat";

export type CheckResult =
  | { ok: true; explanation: CoachExplanation }
  | { ok: false; reason: CheckRefusal };

const MAX_RAW_LENGTH = 3000;
const MAX_WHY_CHARS = 400;
const MIN_WHY_WORDS = 4;

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
const wordsOf = (text: string): string[] => foldAnswer(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const countWords = (text: string) =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/** The card and the answer, as one text: all the model was given. */
const dataOf = (request: CoachRequest): string =>
  [request.question, request.correct, request.answer, request.note].join("\n");

// — Numbers ————————————————————————————————————————————————————

const NUMBER = /\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)(?:[.,]\d+)?|\d+(?:[.,]\d+)*/g;

/** « 0,8 », « 0.8 » and `0{,}8` are one number; « 100,000 » reads both ways. */
const numbersIn = (text: string): string[] =>
  (text.normalize("NFKC").replaceAll("{,}", ",").match(NUMBER) ?? []).flatMap((found) => {
    const value = found.replace(/[ \u00a0\u202f]/g, "");
    const decimal = value.replaceAll(",", ".").replace(/^0+(?=\d)/, "");
    const keys = [decimal.includes(".") ? decimal.replace(/\.?0+$/, "") : decimal];
    if (/^\d{1,3}(?:[.,]\d{3})+$/.test(value)) keys.push(value.replace(/[.,]/g, ""));
    return keys;
  });

// Written numbers from three up: « deux mots », « un cas » are ordinary prose.
const NUMBER_WORDS: Record<string, string> = {
  trois: "3", quatre: "4", cinq: "5", six: "6", sept: "7", huit: "8", neuf: "9", dix: "10",
  onze: "11", douze: "12", quinze: "15", vingt: "20", trente: "30", quarante: "40",
  cinquante: "50", soixante: "60", cent: "100", cents: "100", mille: "1000",
  million: "1000000", millions: "1000000", double: "2", triple: "3", moitie: "0.5",
  "שלוש": "3", "שלושה": "3", "ארבע": "4", "ארבעה": "4", "חמש": "5", "חמישה": "5",
  "שישה": "6", "שבע": "7", "שבעה": "7", "שמונה": "8", "תשע": "9", "תשעה": "9",
  "עשר": "10", "עשרה": "10", "עשרים": "20", "שלושים": "30", "חמישים": "50",
  "מאה": "100", "אלף": "1000", "מיליון": "1000000", "כפול": "2", "חצי": "0.5"
};
const FOLDED_NUMBER_WORDS = new Map(
  Object.entries(NUMBER_WORDS).map(([word, value]) => [foldAnswer(word), value])
);

const inventsNumber = (text: string, data: string): boolean => {
  const known = new Set(numbersIn(data));
  const knownWords = new Set(wordsOf(data));
  // « 100,000 » gives two readings; one of them in the data is enough.
  const digits = text.normalize("NFKC").replaceAll("{,}", ",").match(NUMBER) ?? [];
  if (digits.some((found) => !numbersIn(found).some((key) => known.has(key)))) return true;
  if ((text.match(/\p{N}/gu) ?? []).some((char) => !/\d/.test(char) && !data.includes(char))) {
    return true;
  }
  return wordsOf(text).some((word) => {
    // Hebrew glues « and », « the », « in »… to the number: « ובשלושה ».
    const bare = word.replace(/^[והבלמכש]{1,2}(?=\p{Script=Hebrew}{3})/u, "");
    const value = FOLDED_NUMBER_WORDS.get(word) ?? FOLDED_NUMBER_WORDS.get(bare);
    return value !== undefined && !known.has(value) && !knownWords.has(word) && !knownWords.has(bare);
  });
};

// — Formulas ———————————————————————————————————————————————————

const compact = (text: string) => text.replace(/[\s$`]+/g, "");
const OPERATOR = /[=<>≤≥≠≈±×÷√∑∫∞^\\{}_+*−⋅|]/u;

/** Any formula, code or operator that is not in the data as written. */
const inventsFormula = (text: string, data: string): boolean => {
  const known = compact(data);
  let prose = "";
  for (const segment of parseRichText(text)) {
    if (segment.kind === "text") prose += segment.value;
    else if (segment.kind === "math" || segment.kind === "code") {
      if (!known.includes(compact(segment.value))) return true;
      prose += " ";
    } else return true;
  }
  if (/[$`]/.test(prose)) return true;
  // « SUM(plage) » or « f/L », which hold no operator of the list above.
  for (const [call] of prose.matchAll(/[A-Za-z]{2,}\([^)]*\)?|(?<!\p{L})[A-Za-z]\/[A-Za-z](?!\p{L})/gu)) {
    if (/^[A-Z]{2}|^.\/|[=;,]/.test(call) && !known.includes(compact(call))) return true;
  }
  const tokens = prose.split(/\s+/);
  return tokens.some((token, index) => {
    if (!OPERATOR.test(token)) return false;
    const alone = !/[\p{L}\p{N}]/u.test(token);
    const expression = alone
      ? `${tokens[index - 1] ?? ""}${token}${tokens[index + 1] ?? ""}`
      : token;
    return !known.includes(expression.replace(/^[«"“(]+|[»"”).,;:!?]+$/gu, ""));
  });
};

// — Claims the card does not make ————————————————————————————————

const LINK = /https?:|www\.|\S@\S|\]\(|<\/?[a-z]|\b[\w-]+\.(?:com|org|net|fr|il|io|edu|gov)\b/iu;

// Etymology, pronunciation, sources: nothing on the card can back them.
const CLAIMS = [
  /\p{L}*[ée]tymolog\p{L}*/iu, /(?<!\p{L})(?:latin|latine|grec|grecque|aram[ée]en)(?!\p{L})/iu,
  /(?<!\p{L})(?:racine|prononc\p{L}*|phon[ée]ti\p{L}*)/iu,
  /wikip\p{L}*|larousse|(?<!\p{L})dictionnaire|(?<!\p{L})sources?\s*:/iu,
  /ויקיפדי\p{L}*|(?<!\p{L})[בהלמ]?מילון(?!\p{L})|אטימולוג\p{L}*|(?<!\p{L})ב?(?:לטינית|יוונית|ארמית)(?!\p{L})/u,
  /(?<!\p{L})ה?שורש(?!\p{L})|(?<!\p{L})(?:הוגים|מבטאים|נהגה)(?!\p{L})/u
];
const makesClaim = (text: string, data: string): boolean =>
  CLAIMS.some((claim) => {
    const found = text.match(claim)?.[0];
    return found !== undefined && !foldAnswer(data).includes(foldAnswer(found));
  });

// — Language and tone ————————————————————————————————————————————

const QUOTED = /«[^»]*»|“[^”]*”|(?<!\p{L})"[^"]*"(?!\p{L})/gu;

const FRENCH_WORDS = new Set(
  ("le la les l un une des du de d et est sont a en au aux dans pour par sur avec sans ce cette ces " +
    "qui que qu ne pas mais ou donc alors comme plus moins ta ton tes il elle on se son sa ses " +
    "veut dire signifie c n s").split(" ")
);
const ENGLISH_WORDS = new Set(
  ("the is are of and to your you which while not this that with means mean word answer but it " +
    "because from for an was were its").split(" ")
);

const lettersOnly = (word: string) => word.normalize("NFC").toLocaleLowerCase();

const isInLanguage = (text: string, data: string, language: CoachRequest["language"]): boolean => {
  const known = new Set(wordsOf(data));
  const words = (source: string) => source.match(/\p{L}+/gu) ?? [];
  // A letter of a third script (σ, Arabic, Cyrillic) must come from the card.
  const foreign = text.match(/(?![\p{Script=Latin}\p{Script=Hebrew}])\p{L}/gu) ?? [];
  if (foreign.some((char) => !data.includes(char))) return false;

  const all = words(text);
  const bare = words(text.replace(QUOTED, " "));
  // Words of the card may be cited in their own language, quotes or not.
  const own = bare.filter((word) => !known.has(foldAnswer(word)));
  const hebrew = (word: string) => /\p{Script=Hebrew}/u.test(word);

  if (language === "he") {
    // As written, accents included: « sincère » is not the card's « sincere ».
    const cited = new Set(words(data).map(lettersOnly));
    const latin = all.filter((word) => !hebrew(word) && !cited.has(lettersOnly(word)));
    return (
      bare.filter(hebrew).length >= 3 &&
      !own.some((word) => !hebrew(word)) &&
      // French has no place in the Hebrew version, quoted or not.
      !latin.some((word) => /[àâäéèêëîïôöùûüÿçœæ]/iu.test(word) || FRENCH_WORDS.has(lettersOnly(word)))
    );
  }
  const french = bare.filter((word) => FRENCH_WORDS.has(lettersOnly(word))).length;
  const english = own.filter((word) => ENGLISH_WORDS.has(lettersOnly(word))).length;
  return !own.some(hebrew) && french >= 2 && english <= french / 4;
};

// The voice of the app (« tu », neutral plural), and no guess about what the
// student had in mind. A word of the card itself is not an address.
const TONE = {
  fr: [
    /(?<!\p{L})(?:vous|votre|vos)(?!\p{L})/iu,
    /(?<!\p{L})(?:tu (?:pensais|croyais|voulais)|tu as (?:pens[ée]|cru|voulu))(?!\p{L})/iu,
    /(?<!\p{L})(?:bravo|f[ée]licitations|bien jou[ée]|dommage|attention la prochaine)(?!\p{L})/iu
  ],
  he: [
    /(?<!\p{L})(?:אתה|שלך|טעית|בחרת|כתבת|התבלבלת|שכחת|טענת|ענית|חשבת|אמרת|ציינת|חישבת|הכפלת|השתמשת|תרגמת|הצעת|לקחת|עשית|זכור|שים|אל תשכח)(?!\p{L})/u,
    /\p{Script=Hebrew}\/[יה]?ת?(?!\p{L})/u,
    /(?<!\p{L})ש?(?:חשבתם|התכוונתם|רציתם)(?!\p{L})/u,
    /(?<!\p{L})(?:כל הכבוד|חבל)(?!\p{L})/u
  ]
} as const;
const hasWrongTone = (text: string, data: string, language: CoachRequest["language"]): boolean =>
  TONE[language].some((rule) => {
    const found = text.match(rule)?.[0];
    return found !== undefined && !wordsOf(found).every((word) => wordsOf(data).includes(word));
  });

// — Repetition ———————————————————————————————————————————————————

const GENERIC = new Set(
  (
    "reponse bonne question mot mots carte note signifie veut dire sens cette correcte juste fausse " +
    "attendue etait alors donc mais pour dans avec plus tout elle sont ici celle celui " +
    "התשובה תשובה הנכונה נכונה השאלה שאלה המילה מילה פירוש פירושה משמעות היא הוא זה זו של את לא אלא"
  )
    .split(" ")
    .map(foldAnswer)
);
const contentWords = (text: string) =>
  wordsOf(text).filter((word) => word.length > 2 && !GENERIC.has(word) && !FRENCH_WORDS.has(word));

const MAX_SHARED_RUN = 7;
const sharesRun = (text: string, note: string): boolean => {
  const words = wordsOf(text);
  const known = ` ${wordsOf(note).join(" ")} `;
  return words.some(
    (_, index) =>
      index + MAX_SHARED_RUN < words.length &&
      known.includes(` ${words.slice(index, index + MAX_SHARED_RUN + 1).join(" ")} `)
  );
};

/** Says nothing the screen does not already show. */
const repeats = (text: string, request: CoachRequest): boolean => {
  const content = [...new Set(contentWords(text))];
  const shown = new Set(wordsOf(dataOf(request)));
  if (!content.some((word) => !shown.has(word))) return true;
  const note = new Set(wordsOf(request.note));
  const given = new Set(wordsOf(`${request.question} ${request.correct} ${request.answer}`));
  const beyond = content.filter((word) => !given.has(word));
  return (
    sharesRun(text, request.note) ||
    (beyond.length >= 4 && beyond.filter((word) => note.has(word)).length / beyond.length > 0.7)
  );
};

// ————————————————————————————————————————————————————————————————

const refusalOf = (text: string, request: CoachRequest): CheckRefusal | null => {
  const data = dataOf(request);
  if (/\p{Extended_Pictographic}/u.test(text)) return "tone";
  if (LINK.test(text)) return "link";
  if (inventsFormula(text, data)) return "formula";
  if (inventsNumber(text, data)) return "number";
  if (makesClaim(text, data)) return "claim";
  if (hasWrongTone(text, data, request.language)) return "tone";
  return null;
};

const NOTHING: CoachExplanation = { verdict: "rien", why: "", tip: "" };

const parse = (raw: unknown): { verdict: string; why: string; tip: string } | null => {
  if (typeof raw !== "string" || raw.length > MAX_RAW_LENGTH) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { verdict, why, tip, ...rest } = value as Record<string, unknown>;
  if (typeof verdict !== "string" || typeof why !== "string" || typeof tip !== "string") return null;
  return Object.keys(rest).length ? null : { verdict, why: squash(why), tip: squash(tip) };
};

export const checkExplanation = (
  raw: unknown,
  request: CoachRequest,
  typed: boolean
): CheckResult => {
  const refuse = (reason: CheckRefusal): CheckResult => ({ ok: false, reason });
  const answer = parse(raw);
  if (!answer) return refuse("format");
  const { why, tip } = answer;
  const verdict = verdictsFor(typed).find((known) => known === answer.verdict) as
    | CoachVerdict
    | undefined;
  if (!verdict) return refuse("verdict");
  if (verdict === "rien") return { ok: true, explanation: NOTHING };

  const length = countWords(why);
  if (length < MIN_WHY_WORDS || length > MAX_WHY_WORDS || why.length > MAX_WHY_CHARS) {
    return refuse("length");
  }
  const refusal = refusalOf(why, request) ?? refusalOf(tip, request);
  if (refusal) return refuse(refusal);
  if (!isInLanguage(why, dataOf(request), request.language)) return refuse("language");
  if (repeats(why, request)) return refuse("repeat");

  // The tip is a bonus: one that is too long, in the wrong script or already
  // said is left out, and the explanation, sound on its own, stays.
  const tipWords = [...new Set(contentWords(tip))];
  const said = new Set(wordsOf(`${why} ${request.correct}`));
  const hebrewTip = /\p{Script=Hebrew}/u.test(tip.replace(QUOTED, " "));
  const keepsTip =
    countWords(tip) >= 2 &&
    countWords(tip) <= MAX_TIP_WORDS &&
    tipWords.some((word) => !said.has(word)) &&
    !sharesRun(tip, request.note) &&
    (request.language === "he") === hebrewTip;
  return { ok: true, explanation: { verdict, why, tip: keepsTip ? tip : "" } };
};
