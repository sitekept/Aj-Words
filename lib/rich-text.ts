// Inline markup inside card fields (word, translation, note, example).
//
// Course cards (formulas, spreadsheet functions) need more than plain text, so
// a card field may carry two kinds of inline markup:
//
// - `$…$`  — mathematics in LaTeX, rendered by KaTeX (components/RichText.tsx)
// - `` `…` `` — code, shown in a monospace font
// - `[[fig:<name>]]` — a built-in drawing (lib/figures.ts), e.g. a
//   distribution curve; an unknown name stays plain text
// - `[[T:<compte>|<débits>|<crédits>|<solde>]]` — an accounting T-account,
//   entries separated by `;` (« 200,000 (1); 20,000 (7) »), either side may be
//   empty, the balance names its side (חובה or זכות); anything else stays
//   plain text
//
// `\$` is a literal dollar sign (outside math). An opening `$` or backtick
// with no closing partner is plain text, and a `$` pair only opens math under
// pandoc's spacing rule (isMathPair), so ordinary prose — « 10 $ »,
// « 5 $ et 10 $ », an apostrophe typed as a backtick — stays text.
//
// There is no new card field: markup lives in the existing strings, so the
// editor, storage, cloud sync and lib/item-content.ts carry it untouched.
//
// Pure and framework-free (no `@/` imports): safe to import from node tests.

import { figureAlt, isFigureName } from "./figures.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";

export type RichSegmentKind = "text" | "math" | "code" | "figure" | "taccount";

export type RichSegment = {
  kind: RichSegmentKind;
  /** Text to show (unescaped), TeX source for math, code for code, the
   * drawing's name for a figure, the raw fields of a T-account
   * (parseTAccount reads them). */
  value: string;
  /** Offsets of the whole segment in the source string, markup included. */
  start: number;
  end: number;
};

const findClosing = (source: string, delimiter: string, from: number): number => {
  for (let index = from; index < source.length; index += 1) {
    const char = source[index];
    // Inside math a backslash escapes the next character (`\$`, `\\`).
    if (delimiter === "$" && char === "\\") {
      index += 1;
      continue;
    }
    if (char === delimiter) return index;
  }
  return -1;
};

/**
 * Pandoc's rule for inline math: the opening `$` is followed by a non-space,
 * the closing `$` is preceded by a non-space and not followed by a digit. So
 * « 5 $ et 10 $ » stays prose while `$TC = FC + VC$` is math.
 */
const isMathPair = (source: string, opening: number, closing: number): boolean =>
  !/\s/.test(source[opening + 1] ?? " ") &&
  !/\s/.test(source[closing - 1] ?? " ") &&
  !/[0-9]/.test(source[closing + 1] ?? "");

const FIGURE_OPEN = "[[fig:";
const FIGURE_CLOSE = "]]";
const TACCOUNT_OPEN = "[[T:";

export type TAccount = {
  title: string;
  /** חובה side, one entry per line. */
  debit: string[];
  /** זכות side. */
  credit: string[];
  balance: string;
};

const entriesOf = (field: string) =>
  field
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry && entry !== "—");

/** The fields of a `[[T:…]]` token's body, or null when it is not one. */
export const parseTAccount = (body: string): TAccount | null => {
  const fields = body.split("|");
  // The balance names its side (« 204,000 (חובה) »): the drawing puts it
  // under that side, so a balance without one is not a T-account.
  if (fields.length !== 4 || !fields[0].trim() || !/חובה|זכות/.test(fields[3])) return null;
  return {
    title: fields[0].trim(),
    debit: entriesOf(fields[1]),
    credit: entriesOf(fields[2]),
    balance: fields[3].trim(),
  };
};

/** Splits a card field into text, math, code and figure segments. */
export const parseRichText = (source: string): RichSegment[] => {
  const segments: RichSegment[] = [];
  let text = "";
  let textStart = 0;

  const flushText = (end: number) => {
    if (text) segments.push({ kind: "text", value: text, start: textStart, end });
    text = "";
  };

  let index = 0;
  while (index < source.length) {
    const char = source[index];

    if (char === "\\" && source[index + 1] === "$") {
      if (!text) textStart = index;
      text += "$";
      index += 2;
      continue;
    }

    if (char === "[" && source.startsWith(FIGURE_OPEN, index)) {
      const closing = source.indexOf(FIGURE_CLOSE, index + FIGURE_OPEN.length);
      const name = closing === -1 ? "" : source.slice(index + FIGURE_OPEN.length, closing);
      if (isFigureName(name)) {
        flushText(index);
        segments.push({ kind: "figure", value: name, start: index, end: closing + FIGURE_CLOSE.length });
        index = closing + FIGURE_CLOSE.length;
        textStart = index;
        continue;
      }
    }

    if (char === "[" && source.startsWith(TACCOUNT_OPEN, index)) {
      const closing = source.indexOf(FIGURE_CLOSE, index + TACCOUNT_OPEN.length);
      const body = closing === -1 ? "" : source.slice(index + TACCOUNT_OPEN.length, closing);
      if (parseTAccount(body)) {
        flushText(index);
        segments.push({ kind: "taccount", value: body, start: index, end: closing + FIGURE_CLOSE.length });
        index = closing + FIGURE_CLOSE.length;
        textStart = index;
        continue;
      }
    }

    if (char === "$" || char === "`") {
      const closing = findClosing(source, char, index + 1);
      const inner = closing === -1 ? "" : source.slice(index + 1, closing);
      if (closing !== -1 && inner.trim() && (char === "`" || isMathPair(source, index, closing))) {
        flushText(index);
        segments.push({
          kind: char === "$" ? "math" : "code",
          value: inner,
          start: index,
          end: closing + 1,
        });
        index = closing + 1;
        textStart = index;
        continue;
      }
    }

    if (!text) textStart = index;
    text += char;
    index += 1;
  }

  flushText(source.length);
  return segments;
};

/** True when the field holds at least one math, code, figure or T-account. */
export const hasRichMarkup = (source: string): boolean =>
  parseRichText(source).some((segment) => segment.kind !== "text");

/** True when the field holds a drawing. */
export const hasFigure = (source: string): boolean =>
  parseRichText(source).some((segment) => segment.kind === "figure");

/** True when the field holds a T-account. */
export const hasTAccount = (source: string): boolean =>
  parseRichText(source).some((segment) => segment.kind === "taccount");

/**
 * A T-account in words: aria-label, speech, plain text — in the language of
 * `messages` (French by default).
 */
export const tAccountAlt = (account: TAccount, messages: Messages = MESSAGES.fr): string =>
  messages.figures.tAccount(account);

/**
 * A plain-text rendering for places that cannot show markup (accessible
 * labels, search): delimiters dropped, TeX and code kept as written, a
 * drawing or a T-account replaced by its description, in the language of
 * `messages` (French by default).
 */
export const plainText = (source: string, messages: Messages = MESSAGES.fr): string =>
  parseRichText(source)
    .map((segment) =>
      segment.kind === "figure"
        ? figureAlt(segment.value, messages)
        : segment.kind === "taccount"
          ? tAccountAlt(parseTAccount(segment.value)!, messages)
          : segment.value
    )
    .join("");

/**
 * Applies `transform` to the plain-text parts of the source only, leaving math
 * and code exactly as written. Used so that `__` inside LaTeX (`x__i`) or code
 * is never read as a fill-in-the-blank gap.
 */
export const mapPlainParts = (
  source: string,
  transform: (part: string) => string,
): string => {
  let result = "";
  let cursor = 0;
  for (const segment of parseRichText(source)) {
    if (segment.kind === "text") continue;
    result += transform(source.slice(cursor, segment.start));
    result += source.slice(segment.start, segment.end);
    cursor = segment.end;
  }
  return result + transform(source.slice(cursor));
};

/** The source with every math, code and figure segment removed. */
export const withoutRichSegments = (source: string): string => {
  let result = "";
  let cursor = 0;
  for (const segment of parseRichText(source)) {
    if (segment.kind === "text") continue;
    result += source.slice(cursor, segment.start);
    cursor = segment.end;
  }
  return result + source.slice(cursor);
};
