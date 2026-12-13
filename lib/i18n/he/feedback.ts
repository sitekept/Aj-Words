// Hebrew of lib/i18n/fr/feedback.ts: the e-mail a student sends to the
// maintainer. The subject starts with Hebrew so that a mail client lays it out
// right to left. `satisfies` makes a missing or extra key a compile error.

import type { FeedbackMessages } from "../fr/feedback.ts";

export const feedback = {
  subject: (build: string) => `משוב על גרסת הבטא של Mila (${build})`,
  body: (build: string, browser: string) =>
    [
      "תארו מה קרה, ומה עשיתם רגע לפני כן:",
      "",
      "",
      "---",
      "נא להשאיר את השורות שלמטה, הן עוזרות לי לשחזר את הבעיה:",
      `גרסה: ${build}`,
      `דפדפן: ${browser}`
    ].join("\n"),
  unknownBrowser: "לא ידוע"
} satisfies FeedbackMessages;
