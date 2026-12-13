// The interface texts, one file per screen and per language:
// lib/i18n/fr/<screen>.ts and lib/i18n/he/<screen>.ts, assembled here.
//
// - French is the reference: `Messages` is derived from the French objects,
//   and each Hebrew file `satisfies` its French type, so a missing (or extra)
//   Hebrew key is a compile error. lib/i18n-parity.test.ts also checks, at
//   run time, the same keys and the same function arities.
// - Plain text is a string; a text with a plural or a variable is a function
//   taking its values (`listCount: (n: number) => …`). French plural: `n <= 1`
//   is singular (zero included). Hebrew picks its own forms in its function.
// - Pure data, no React: pure modules can take `messages: Messages = MESSAGES.fr`
//   as a parameter. React components read them with `useMessages()`
//   (lib/i18n/context.ts), provided by VocabularyApp.
// - Relative imports with `.ts`, like the rest of lib/: `node --test` runs it.

import type { Locale } from "../locale.ts";
import { app as frApp } from "./fr/app.ts";
import { examPicker as frExamPicker } from "./fr/exam-picker.ts";
import { language as frLanguage } from "./fr/language.ts";
import { notFound as frNotFound } from "./fr/not-found.ts";
import { app as heApp } from "./he/app.ts";
import { examPicker as heExamPicker } from "./he/exam-picker.ts";
import { language as heLanguage } from "./he/language.ts";
import { notFound as heNotFound } from "./he/not-found.ts";

const fr = {
  app: frApp,
  examPicker: frExamPicker,
  language: frLanguage,
  notFound: frNotFound
};

export type Messages = typeof fr;

const he = {
  app: heApp,
  examPicker: heExamPicker,
  language: heLanguage,
  notFound: heNotFound
} satisfies Messages;

export const MESSAGES: Readonly<Record<Locale, Messages>> = { fr, he };

/** The texts of `locale`; French when there is no locale yet. */
export const messagesFor = (locale: Locale | null | undefined): Messages =>
  locale ? MESSAGES[locale] : MESSAGES.fr;
