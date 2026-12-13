import { DEFAULT_LOCALE, type Locale } from "./locale.ts";

/**
 * The `Intl` locale of each language of the app: every user-facing date and
 * number is formatted in it, and sorting uses it.
 *
 * Pinned rather than left to the browser: the interface is written in one
 * language, so `Intl.DateTimeFormat(undefined, …)` would render "Nov 22" and
 * "Mon" for a tester whose device is set to English — a mixed-locale
 * interface reads worse than a consistent one. Weekday and month names come
 * from `Intl`, so there is no hand-written translation table to drift.
 */
export const INTL_LOCALES: Readonly<Record<Locale, string>> = {
  fr: "fr-FR",
  he: "he-IL"
};

/** The `Intl` locale of `locale` (French by default): `uiLocale(useLocale())`. */
export const uiLocale = (locale: Locale = DEFAULT_LOCALE): string => INTL_LOCALES[locale];

/** The French one, `"fr-FR"`: what the interface used before it had languages. */
export const UI_LOCALE = INTL_LOCALES.fr;
