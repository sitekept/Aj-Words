"use client";

// React access to the interface texts (lib/i18n/index.ts). The context's
// DEFAULT is the French messages, so a component rendered without a provider
// (a test, an error page, a screen outside VocabularyApp) still shows French.

import { createContext, createElement, useContext, type ReactNode } from "react";
import { MESSAGES, type Messages } from "./index.ts";

export const MessagesContext = createContext<Messages>(MESSAGES.fr);

/** The texts of the language in use. */
export const useMessages = (): Messages => useContext(MessagesContext);

export function MessagesProvider({
  messages,
  children
}: {
  messages: Messages;
  children?: ReactNode;
}) {
  return createElement(MessagesContext.Provider, { value: messages }, children);
}
