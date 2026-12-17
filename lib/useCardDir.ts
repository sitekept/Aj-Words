"use client";

// `dir` for card text, from the language in use (lib/text-direction.ts).

import { useCallback } from "react";
import { useLocale } from "./i18n/context.ts";
import { cardDir, explanationDir, fieldDir } from "./text-direction.ts";

/**
 * `const dirOf = useCardDir();  <p dir={dirOf(item.note)}>` — "rtl" for a text
 * with Hebrew letters in the Hebrew version, "auto" everywhere else (the
 * French page included, so its DOM is what it always was).
 */
export const useCardDir = (): ((text: string | null | undefined) => "auto" | "rtl") => {
  const locale = useLocale();
  return useCallback((text) => cardDir(text, locale), [locale]);
};

/** `<input dir={fieldDirOf(value)} />`: see `fieldDir`. */
export const useFieldDir = (): ((value: string) => "auto" | "rtl") => {
  const locale = useLocale();
  return useCallback((value) => fieldDir(value, locale), [locale]);
};

/** `<p dir={explanationDirOf(item.note)} />`: see `explanationDir`. */
export const useExplanationDir = (): ((text: string) => "auto" | "rtl" | "ltr") => {
  const locale = useLocale();
  return useCallback((text) => explanationDir(text, locale), [locale]);
};
