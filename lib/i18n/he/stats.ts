// Hebrew of lib/i18n/fr/stats.ts: the days of the « לחזרה » forecast. The
// weekday comes from Intl in he-IL (« יום ג׳ »); the date is day-first, as in
// Israel too (« 20/12 »).

import { uiLocale } from "../../formatting.ts";
import type { StatsMessages } from "../fr/stats.ts";

export const stats = {
  today: "היום",
  tomorrow: "מחר",
  weekday: (day: Date) =>
    new Intl.DateTimeFormat(uiLocale("he"), { weekday: "short" }).format(day),
  date: (day: Date) => `${day.getDate()}/${day.getMonth() + 1}`
} satisfies StatsMessages;
