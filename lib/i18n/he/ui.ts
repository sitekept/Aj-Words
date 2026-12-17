// Hebrew of lib/i18n/fr/ui.ts (the shared primitives). `satisfies` makes a
// missing or extra key a compile error.

import type { UiMessages } from "../fr/ui.ts";

export const ui = {
  close: "סגירה",
  logo: (title: string) => `הלוגו של ${title}`,
  niqqud: "ניקוד"
} satisfies UiMessages;
