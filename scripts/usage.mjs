// `npm run usage` — how Mila is used, from the anonymous usage events (see
// supabase/usage-events.sql and lib/usage-events.ts): devices, new vs returning,
// who comes back, which exercises and lists. Days are UTC.
//
// The devices listed in .usage/appareils-ignores.txt (the maintainer's own, see
// `npm run usage:devices`) are left out.
//
// Needs, in .env.local:
//   NEXT_PUBLIC_USAGE_URL   the Supabase project URL (https://<ref>.supabase.co)
//   USAGE_SERVICE_KEY       Supabase → Settings → API Keys → the secret /
//                           service_role key. Local only, never NEXT_PUBLIC_.

import process from "node:process";
import { fetchEvents, readIgnoredDevices, requireUsageConfig } from "./usage-source.mjs";

requireUsageConfig();

const { summarizeUsage, USAGE_FETCH_DAYS } = await import("../lib/usage-report.ts");
const { dropIgnoredDevices, mockLabel, LOCAL_LIST_ID, LOCAL_LIST_TITLE } = await import(
  "../lib/usage-export.ts"
);
const { getBuiltinList } = await import("../lib/builtin-vocabulary.ts");
const { EXAM_IDS } = await import("../lib/exams.ts");

const WINDOWS = [7, 30];

const pct = (share) => `${Math.round(share * 100)} %`;
const num = (n) => n.toLocaleString("fr-FR");
const one = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

const listLabel = (listId) => {
  if (listId === LOCAL_LIST_ID) return LOCAL_LIST_TITLE;
  if (listId.startsWith("mock:")) return mockLabel(listId, EXAM_IDS);
  try {
    return getBuiltinList(listId, "fr")?.title ?? listId;
  } catch {
    return listId;
  }
};

const table = (rows) => {
  const width = Math.max(...rows.map(([label]) => label.length));
  return rows.map(([label, value]) => `  ${label.padEnd(width)}  ${value}`).join("\n");
};

const counts = (record) =>
  Object.entries(record)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([key, n]) => [key, num(n)]);

const print = (summary, days) => {
  console.log(`\n=== ${days} derniers jours (jours UTC) ===\n`);
  console.log(
    table([
      ["Appareils actifs", num(summary.devices)],
      ["  dont nouveaux", num(summary.newDevices)],
      ["  dont de retour", num(summary.returningDevices)],
      ["Jours actifs par appareil et par semaine", one(summary.avgActiveDaysPerWeek)],
      ["Revenus après 1 jour", pct(summary.returnedAfter.d1)],
      ["Revenus après 7 jours", pct(summary.returnedAfter.d7)],
      ["Revenus après 30 jours", pct(summary.returnedAfter.d30)],
      ["Exercices lancés", num(summary.exercises)],
      ["Exercices terminés", pct(summary.finishedShare)]
    ])
  );

  const section = (title, rows) => {
    if (rows.length > 0) {
      console.log(`\n${title}\n${table(rows)}`);
    }
  };
  section("Formats", counts(summary.byFormat));
  section("Langues", counts(summary.byLocale));
  section("Familles", counts(summary.byFamily));
  section(
    "Listes les plus utilisées",
    summary.byList.slice(0, 15).map(({ listId, starts }) => [listLabel(listId), num(starts)])
  );
  section(
    "Appareils actifs par jour",
    summary.activeByDay.map(({ day, devices }) => [day, num(devices)])
  );
};

try {
  const now = Date.now();
  const all = await fetchEvents(now);
  // The maintainer's own devices (.usage/appareils-ignores.txt) are left out.
  const ignored = readIgnoredDevices();
  const events = dropIgnoredDevices(all, ignored);
  console.log(`Usage de Mila (${num(events.length)} événements anonymes sur ${USAGE_FETCH_DAYS} jours)`);
  if (events.length < all.length) {
    const devices = new Set(all.map((event) => event.device)).size - new Set(events.map((event) => event.device)).size;
    console.log(`Tes appareils ignorés : ${num(devices)} (${num(all.length - events.length)} événements écartés)`);
  }
  for (const days of WINDOWS) {
    print(summarizeUsage(events, new Date(now), days), days);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
