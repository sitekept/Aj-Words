// The interface texts, one file per screen and per language:
// lib/i18n/fr/<screen>.ts and lib/i18n/he/<screen>.ts, assembled here.
// How to use and extend them: docs/hebrew-version/i18n-api.md.
//
// - French is the reference: `Messages` is derived from the French objects,
//   and each Hebrew file `satisfies` its French type, so a missing (or extra)
//   Hebrew key is a compile error. lib/i18n-parity.test.ts also checks, at
//   run time, the same keys and the same function arities.
// - Plain text is a string; a text with a plural or a variable is a function
//   taking its values (`listCount: (n: number) => …`). French plural: `n <= 1`
//   is singular (zero included). Hebrew picks its own forms in its function.
// - Every Hebrew screen is translated. A Hebrew file that re-exported the
//   French object (`export { quiz } from "../fr/quiz.ts"`) would be
//   « pending » and show French: `pendingScreens` lists such screens and
//   lib/i18n-parity.test.ts requires that list to be empty.
// - Pure data, no React: pure modules take `messages: Messages = MESSAGES.fr`
//   as their last parameter. React components read them with `useMessages()`
//   (lib/i18n/context.ts), provided by VocabularyApp.
// - Every screen is registered here, once; a new screen adds its two files
//   and its two lines below.
// - Relative imports with `.ts`, like the rest of lib/: `node --test` runs it.

import type { Locale } from "../locale.ts";
import { account as frAccount } from "./fr/account.ts";
import { agreement as frAgreement } from "./fr/agreement.ts";
import { app as frApp } from "./fr/app.ts";
import { coach as frCoach } from "./fr/coach.ts";
import { daily as frDaily } from "./fr/daily.ts";
import { errors as frErrors } from "./fr/errors.ts";
import { examPicker as frExamPicker } from "./fr/exam-picker.ts";
import { exams as frExams } from "./fr/exams.ts";
import { feedback as frFeedback } from "./fr/feedback.ts";
import { figures as frFigures } from "./fr/figures.ts";
import { flashcards as frFlashcards } from "./fr/flashcards.ts";
import { history as frHistory } from "./fr/history.ts";
import { installGuide as frInstallGuide } from "./fr/install-guide.ts";
import { language as frLanguage } from "./fr/language.ts";
import { legal as frLegal } from "./fr/legal.ts";
import { library as frLibrary } from "./fr/library.ts";
import { listDetail as frListDetail } from "./fr/list-detail.ts";
import { listForm as frListForm } from "./fr/list-form.ts";
import { motivation as frMotivation } from "./fr/motivation.ts";
import { notFound as frNotFound } from "./fr/not-found.ts";
import { plan as frPlan } from "./fr/plan.ts";
import { progress as frProgress } from "./fr/progress.ts";
import { quizOptions as frQuizOptions } from "./fr/quiz-options.ts";
import { quiz as frQuiz } from "./fr/quiz.ts";
import { reminders as frReminders } from "./fr/reminders.ts";
import { score as frScore } from "./fr/score.ts";
import { shell as frShell } from "./fr/shell.ts";
import { stats as frStats } from "./fr/stats.ts";
import { storage as frStorage } from "./fr/storage.ts";
import { sync as frSync } from "./fr/sync.ts";
import { tags as frTags } from "./fr/tags.ts";
import { timer as frTimer } from "./fr/timer.ts";
import { ui as frUi } from "./fr/ui.ts";
import { welcome as frWelcome } from "./fr/welcome.ts";
import { wordForm as frWordForm } from "./fr/word-form.ts";
import { account as heAccount } from "./he/account.ts";
import { agreement as heAgreement } from "./he/agreement.ts";
import { app as heApp } from "./he/app.ts";
import { coach as heCoach } from "./he/coach.ts";
import { daily as heDaily } from "./he/daily.ts";
import { errors as heErrors } from "./he/errors.ts";
import { examPicker as heExamPicker } from "./he/exam-picker.ts";
import { exams as heExams } from "./he/exams.ts";
import { feedback as heFeedback } from "./he/feedback.ts";
import { figures as heFigures } from "./he/figures.ts";
import { flashcards as heFlashcards } from "./he/flashcards.ts";
import { history as heHistory } from "./he/history.ts";
import { installGuide as heInstallGuide } from "./he/install-guide.ts";
import { language as heLanguage } from "./he/language.ts";
import { legal as heLegal } from "./he/legal.ts";
import { library as heLibrary } from "./he/library.ts";
import { listDetail as heListDetail } from "./he/list-detail.ts";
import { listForm as heListForm } from "./he/list-form.ts";
import { motivation as heMotivation } from "./he/motivation.ts";
import { notFound as heNotFound } from "./he/not-found.ts";
import { plan as hePlan } from "./he/plan.ts";
import { progress as heProgress } from "./he/progress.ts";
import { quizOptions as heQuizOptions } from "./he/quiz-options.ts";
import { quiz as heQuiz } from "./he/quiz.ts";
import { reminders as heReminders } from "./he/reminders.ts";
import { score as heScore } from "./he/score.ts";
import { shell as heShell } from "./he/shell.ts";
import { stats as heStats } from "./he/stats.ts";
import { storage as heStorage } from "./he/storage.ts";
import { sync as heSync } from "./he/sync.ts";
import { tags as heTags } from "./he/tags.ts";
import { timer as heTimer } from "./he/timer.ts";
import { ui as heUi } from "./he/ui.ts";
import { welcome as heWelcome } from "./he/welcome.ts";
import { wordForm as heWordForm } from "./he/word-form.ts";

const fr = {
  // Translated in phase 1.
  app: frApp,
  examPicker: frExamPicker,
  language: frLanguage,
  notFound: frNotFound,
  legal: frLegal,
  // Shared modules (task 2.0).
  exams: frExams,
  figures: frFigures,
  timer: frTimer,
  stats: frStats,
  quizOptions: frQuizOptions,
  storage: frStorage,
  motivation: frMotivation,
  feedback: frFeedback,
  ui: frUi,
  errors: frErrors,
  // Task 2.1.
  quiz: frQuiz,
  // The daily reminder (lib/features.ts).
  reminders: frReminders,
  // Task 2.2.
  listDetail: frListDetail,
  library: frLibrary,
  progress: frProgress,
  history: frHistory,
  tags: frTags,
  // Task 2.3.
  shell: frShell,
  welcome: frWelcome,
  installGuide: frInstallGuide,
  sync: frSync,
  listForm: frListForm,
  wordForm: frWordForm,
  // Task 2.4.
  score: frScore,
  flashcards: frFlashcards,
  daily: frDaily,
  plan: frPlan,
  account: frAccount,
  // Behind lib/features.ts.
  coach: frCoach,
  agreement: frAgreement
};

export type Messages = typeof fr;

/** A screen: one file per language under lib/i18n/<locale>/. */
export type Screen = keyof Messages;

const he = {
  app: heApp,
  examPicker: heExamPicker,
  language: heLanguage,
  notFound: heNotFound,
  legal: heLegal,
  exams: heExams,
  figures: heFigures,
  timer: heTimer,
  stats: heStats,
  quizOptions: heQuizOptions,
  storage: heStorage,
  motivation: heMotivation,
  feedback: heFeedback,
  ui: heUi,
  errors: heErrors,
  quiz: heQuiz,
  reminders: heReminders,
  listDetail: heListDetail,
  library: heLibrary,
  progress: heProgress,
  history: heHistory,
  tags: heTags,
  shell: heShell,
  welcome: heWelcome,
  installGuide: heInstallGuide,
  sync: heSync,
  listForm: heListForm,
  wordForm: heWordForm,
  score: heScore,
  flashcards: heFlashcards,
  daily: heDaily,
  plan: hePlan,
  account: heAccount,
  coach: heCoach,
  agreement: heAgreement
} satisfies Messages;

export const MESSAGES: Readonly<Record<Locale, Messages>> = { fr, he };

/** The texts of `locale`; French when there is no locale yet. */
export const messagesFor = (locale: Locale | null | undefined): Messages =>
  locale ? MESSAGES[locale] : MESSAGES.fr;

/**
 * The screens of `messages` still showing the French texts: those whose
 * object IS the French one (a Hebrew file that only re-exports
 * `../fr/<screen>.ts`). Asked about French itself, it lists every screen:
 * French is the reference. Phase 4 asserts that `pendingScreens(MESSAGES.he)`
 * is empty.
 */
export const pendingScreens = (
  messages: Messages,
  reference: Messages = MESSAGES.fr
): Screen[] =>
  (Object.keys(reference) as Screen[]).filter((screen) => messages[screen] === reference[screen]);
