// Inline markup inside card fields (word, translation, note, example).
//
// Course cards (formulas, spreadsheet functions) need more than plain text, so
// a card field may carry two kinds of inline markup:
//
// - `$…$`  — mathematics in LaTeX, rendered by KaTeX (components/RichText.tsx)
// - `` `…` `` — code, shown in a monospace font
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

export type RichSegmentKind = "text" | "math" | "code";

export type RichSegment = {
  kind: RichSegmentKind;
  /** Text to show (unescaped), TeX source for math, code for code. */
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

/** Splits a card field into text, math and code segments. */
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

/** True when the field holds at least one math or code segment. */
export const hasRichMarkup = (source: string): boolean =>
  parseRichText(source).some((segment) => segment.kind !== "text");

/**
 * A plain-text rendering for places that cannot show markup (accessible
 * labels, search): delimiters dropped, TeX and code kept as written.
 */
export const plainText = (source: string): string =>
  parseRichText(source)
    .map((segment) => segment.value)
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

/** The source with every math and code segment removed. */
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
