// Hebrew vowel points (niqqud), added to card texts when they are DISPLAYED.
//
// The cards themselves stay unpointed: grading, search, progress, saved
// sessions and speech all work on the plain text, and only
// components/RichText.tsx shows the pointed one. The points live in
// lib/niqqud-data.json (wired to the bundle by lib/builtin-niqqud.ts):
//
// - `words`: the usual pointing of a word, keyed by the word as written. An
//   abbreviation (« ע"י », « ח: ») maps to itself.
// - `texts`: the exceptions a sentence imposes (ספר is a book or a barber),
//   keyed by the card text, then by the rank of the Hebrew word in it (from 0,
//   markup not counted).
//
// Points are only ever ADDED: the letters are those of the card, so its plene
// spelling (ktiv male) is kept. A text that is not in the bundle (a list
// created in the app) is shown exactly as typed.
//
// Pure and framework-free: no "@/..." runtime imports (testable under
// `node --test`). Storage access never throws.

import { getClozePrompt } from "./cloze.ts";
import { mapPlainParts } from "./rich-text.ts";

export type NiqqudData = {
  words: Record<string, string>;
  texts: Record<string, Record<string, string>>;
};

/** A Hebrew word, inner or final geresh / gershayim included (ע"י, נק'). */
const HEBREW_WORD = /[א-ת]+(?:["'׳״][א-ת]+)*['׳]?/g;

/** Vowel points, dagesh, shin / sin dots — not the maqaf (U+05BE). */
const POINTS = /[֑-ׇֽֿׁׂׅׄ]/g;

export const stripNiqqud = (text: string): string => text.replace(POINTS, "");

const mapHebrewWords = (text: string, map: (word: string, rank: number) => string): string => {
  let rank = 0;
  return mapPlainParts(text, (part) =>
    part.replace(HEBREW_WORD, (word) => map(word, rank++))
  );
};

/** The Hebrew words of a card text, in order, outside formulas, code and drawings. */
export const hebrewWordsOf = (text: string): string[] => {
  const words: string[] = [];
  mapHebrewWords(text, (word) => {
    words.push(word);
    return word;
  });
  return words;
};

export type Niqqud = {
  /** The text with its vowel points; unchanged when it is not a known one. */
  pointed: (text: string) => string;
  /** Would `pointed` change the text? */
  hasNiqqud: (text: string) => boolean;
};

/** `texts`: every text that may be pointed (the bundle's). */
export const createNiqqud = (data: NiqqudData, texts: Iterable<string>): Niqqud => {
  const words = new Map(Object.entries(data.words));
  // A gap-fill prompt is shown with its blank normalized (lib/cloze.ts), so
  // texts are known under that form.
  const known = new Set(Array.from(texts, getClozePrompt));
  const exceptions = new Map(
    Object.entries(data.texts).map(([text, ranks]) => [getClozePrompt(text), ranks])
  );

  const pointed = (text: string): string => {
    const key = getClozePrompt(text);
    if (!known.has(key)) {
      return text;
    }
    const ranks = exceptions.get(key);
    return mapHebrewWords(text, (word, rank) => ranks?.[rank] ?? words.get(word) ?? word);
  };

  return { pointed, hasNiqqud: (text) => pointed(text) !== text };
};

export const NIQQUD_STORAGE_KEY = "ajwords.v1.niqqud";

/** Are the vowels shown? Yes unless the student turned them off. */
export const readNiqqudShown = (): boolean => {
  try {
    return window.localStorage.getItem(NIQQUD_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
};

export const writeNiqqudShown = (shown: boolean): void => {
  try {
    if (shown) {
      window.localStorage.removeItem(NIQQUD_STORAGE_KEY);
    } else {
      window.localStorage.setItem(NIQQUD_STORAGE_KEY, "off");
    }
  } catch {
    // The choice still applies until the page is closed.
  }
};
