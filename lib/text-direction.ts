// The writing direction of a piece of CARD text (a word, a translation, a
// note, a list title) — what `dir="auto"` would have to decide, decided better.
//
// `dir="auto"` follows the first STRONG character. In the Hebrew version that
// is wrong for a Hebrew note that opens with a quoted English word or a
// formula (« "Unless X" = … », `$E = A - L$ …`): it would lay out left to
// right. So in Hebrew a text that holds Hebrew letters is right to left,
// whatever it starts with; any other text stays "auto" (an English headword is
// left to right, and a bare formula too). In French nothing changes: "auto",
// exactly as before — a Hebrew option on the French page aligns as today.
//
// Pure and framework-free (no "@/..." import), testable under `node --test`.

import type { Locale } from "./locale.ts";

/** The Hebrew block (letters, niqqud, cantillation) and its presentation forms. */
const HEBREW_LETTER = /[\u0590-\u05FF\uFB1D-\uFB4F]/u;

/** Does the text contain at least one Hebrew letter (or niqqud)? */
export const hasHebrew = (text: string | null | undefined): boolean =>
  Boolean(text) && HEBREW_LETTER.test(text as string);

/**
 * The `dir` attribute for card text: "rtl" for a text with Hebrew letters in
 * the Hebrew version, "auto" in every other case (the French page included).
 */
export const cardDir = (
  text: string | null | undefined,
  locale: Locale
): "auto" | "rtl" => (locale === "he" && hasHebrew(text) ? "rtl" : "auto");

/**
 * `dir` of an explanation (a card's note or example). On the French page
 * "auto" would lay a French remark out right to left as soon as it opens with
 * the Hebrew word it comments (« אף ש- = למרות ש- ; … »), scrambling it: a text
 * with at least as many Latin letters as Hebrew ones reads left to right.
 * Formulas and code do not count. Otherwise, like any card text.
 */
export const explanationDir = (
  text: string,
  locale: Locale
): "auto" | "rtl" | "ltr" => {
  const prose = text.replace(/\$[^$]*\$|`[^`]*`/g, "");
  const latin = prose.match(/\p{Script=Latin}/gu)?.length ?? 0;
  const hebrew = prose.match(/\p{Script=Hebrew}/gu)?.length ?? 0;
  return locale === "fr" && hebrew > 0 && latin >= hebrew ? "ltr" : cardDir(text, locale);
};

/**
 * Step of the arrow keys in a two-column grid read in the page's direction:
 * left and right swap when the page is right to left (the columns are
 * mirrored), up and down never do. `0` for any other key.
 */
export const arrowKeyStep = (key: string, rtl: boolean): -1 | 0 | 1 => {
  switch (key) {
    case "ArrowDown":
      return 1;
    case "ArrowUp":
      return -1;
    case "ArrowRight":
      return rtl ? -1 : 1;
    case "ArrowLeft":
      return rtl ? 1 : -1;
    default:
      return 0;
  }
};

/**
 * `dir` of a text field. "auto" follows what is typed: an English answer runs
 * left to right with its caret and punctuation in place, a Hebrew one right to
 * left. An EMPTY field has nothing to follow, and "auto" would show its Hebrew
 * placeholder (and the caret) at the left: in the Hebrew version it starts
 * right to left, then lets the first letter decide. In French, always "auto":
 * an empty field is left to right, as it always was, and a Hebrew answer typed
 * on a YAEL list runs right to left.
 */
export const fieldDir = (value: string, locale: Locale): "auto" | "rtl" =>
  locale === "he" && value === "" ? "rtl" : "auto";
