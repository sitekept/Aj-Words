// The days of the « à revoir » forecast (lib/stats.ts `dueByDay`): today,
// tomorrow, then the weekday, then a short date. The date formats belong to
// the language, so they live here.

import { uiLocale } from "../../formatting.ts";

export const stats = {
  today: "aujourd'hui",
  tomorrow: "demain",
  /** Days 2 to 6: the weekday, short (« mar. »). */
  weekday: (day: Date) =>
    new Intl.DateTimeFormat(uiLocale("fr"), { weekday: "short" }).format(day),
  /** From day 7: day-first, as French convention has it (« 20/12 »). */
  date: (day: Date) => `${day.getDate()}/${day.getMonth() + 1}`
};

export type StatsMessages = typeof stats;
