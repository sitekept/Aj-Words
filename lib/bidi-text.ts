// A check for authored texts mixing Hebrew and Latin letters (used by the
// content tests of the bundled lists and of the course exams).

/**
 * What the browser moves around in a mixed line: a digit, a formula or a comma
 * that follows a letter of the other direction with no word in between joins
 * that letter. « type א : 1 X » is then read « type 1 : א X », another question.
 */
export function reorderedPart(text: string, locale: "fr" | "he"): string | null {
  const plain = text.replace(/\[\[[^\]]*\]\]/g, "§").replace(/\$[^$]*\$/g, "§");
  const first = plain.match(/[A-Za-zÀ-ÿא-ת]/)?.[0] ?? "";
  const rtl = locale === "he" ? /[א-ת]/.test(plain) : /[א-ת]/.test(first);
  const other = rtl ? "A-Za-zÀ-ÿ" : "א-ת";
  const gap = "[^A-Za-zÀ-ÿא-ת]*?";
  return plain.match(new RegExp(`[${other}]${gap}(?:\\d|[§·,;:]${gap}[${other}])`))?.[0] ?? null;
}
