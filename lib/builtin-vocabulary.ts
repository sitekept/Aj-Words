// The real bundle: lib/builtin-vocabulary-data.json read through the
// catalogue of lib/builtin-catalogue.ts (where the two-language shape is
// documented). Every export reads French by default, so a caller that names no
// language keeps the meaning it always had.
//
// Relative imports with `.ts` and a JSON import attribute, so `node --test`
// can load this module (and lib/vocabulary-storage.ts on top of it).

import builtinVocabularyData from "./builtin-vocabulary-data.json" with { type: "json" };
import type { WordList } from "@/types/vocabulary";
import { DEFAULT_LOCALE, type Locale } from "./locale.ts";
import {
  createBuiltinCatalogue,
  isListVisibleWith,
  validBuiltinEntries,
  type BuiltinCatalogue
} from "./builtin-catalogue.ts";

/** The bundled lists in every language (the real data file). */
export const builtinCatalogue: BuiltinCatalogue = createBuiltinCatalogue(
  validBuiltinEntries(builtinVocabularyData)
);

/**
 * Every bundled list in `locale` — always all of them; a list without a
 * version in that language comes with its French content (see
 * lib/builtin-catalogue.ts). Visibility is `isListVisibleIn`.
 */
export const builtinListsFor = (locale: Locale = DEFAULT_LOCALE): WordList[] =>
  builtinCatalogue.listsFor(locale);

/** The bundled lists in French, as they have always been compiled. */
export const builtinLists: WordList[] = builtinListsFor(DEFAULT_LOCALE);

export const getBuiltinList = (
  listId: string,
  locale: Locale = DEFAULT_LOCALE
): WordList | undefined => builtinCatalogue.get(listId, locale);

/** Is `listId` a bundled list? Never depends on the language. */
export const isBuiltinListId = (listId: string) => builtinCatalogue.has(listId);

/**
 * Is `list` shown in `locale`? Every list in French; in Hebrew a bundled list
 * only when it has a `he` block; a retired one nowhere. A list created in the
 * app always is.
 */
export const isListVisibleIn = (list: { id: string }, locale: Locale): boolean =>
  isListVisibleWith(builtinCatalogue, list, locale);
