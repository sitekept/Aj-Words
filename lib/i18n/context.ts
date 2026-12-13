"use client";

// React access to the interface texts (lib/i18n/index.ts) and to the language
// itself (dates, numbers, sorting: lib/formatting.ts `uiLocale`). The
// contexts' DEFAULTS are French, so a component rendered without a provider
// (a test, an error page, a screen outside VocabularyApp) still shows French.

import { createContext, createElement, useContext, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "../locale.ts";
import { MESSAGES, type Messages } from "./index.ts";

export const MessagesContext = createContext<Messages>(MESSAGES.fr);

export const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** The texts of the language in use. */
export const useMessages = (): Messages => useContext(MessagesContext);

/**
 * The language in use, for what the dictionary does not carry: `Intl`
 * formatting (`uiLocale(useLocale())`), collation, `lang` attributes.
 */
export const useLocale = (): Locale => useContext(LocaleContext);

/**
 * Provides the language and its texts. `messages` defaults to the texts of
 * `locale`; pass both only when they must differ (they never should).
 */
export function MessagesProvider({
  locale = DEFAULT_LOCALE,
  messages = MESSAGES[locale],
  children
}: {
  locale?: Locale;
  messages?: Messages;
  children?: ReactNode;
}) {
  return createElement(
    LocaleContext.Provider,
    { value: locale },
    createElement(MessagesContext.Provider, { value: messages }, children)
  );
}
