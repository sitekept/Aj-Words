// Hebrew of lib/i18n/fr/app.ts. Gender-neutral plural (« בחרו »), never
// « בחר » / « בחרי ». `satisfies` makes a missing or extra key a compile error.

import type { AppMessages } from "../fr/app.ts";

export const app = {
  loading: "טוענים את Mila",
  languageControl: "שפה",
  changeLanguage: {
    title: "להחליף שפה?",
    body: "תרגולים שהתחלתם יתחילו מההתחלה בשפה החדשה. ההתקדמות שלכם נשמרת.",
    cancel: "ביטול",
    confirm: "החלפת שפה"
  }
} satisfies AppMessages;
