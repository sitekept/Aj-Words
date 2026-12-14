// `npm run usage` — how Mila is used, from the anonymous usage events (see
// supabase/usage-events.sql and lib/usage-events.ts): devices, new vs returning,
// who comes back, which exercises and lists. Days are UTC.
//
// Needs, in .env.local:
//   NEXT_PUBLIC_USAGE_URL   the Supabase project URL (https://<ref>.supabase.co)
//   USAGE_SERVICE_KEY       Supabase → Settings → API Keys → the secret /
//                           service_role key. Local only, never NEXT_PUBLIC_.

import { existsSync } from "node:fs";
import process from "node:process";

const ENV_FILE = new URL("../.env.local", import.meta.url);
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const baseUrl = process.env.NEXT_PUBLIC_USAGE_URL?.replace(/\/+$/, "");
const serviceKey = process.env.USAGE_SERVICE_KEY;

const missing = [
  !baseUrl && "  NEXT_PUBLIC_USAGE_URL=…   (l'URL du projet Supabase, https://<ref>.supabase.co)",
  !serviceKey && "  USAGE_SERVICE_KEY=…       (Supabase → Settings → API Keys → clé secrète / service_role ; jamais NEXT_PUBLIC_)"
].filter(Boolean);

if (missing.length > 0) {
  console.error(
    [
      "Il manque la configuration pour lire l'usage.",
      "Ajoute dans .env.local :",
      ...missing,
      "Et crée la table : colle supabase/usage-events.sql dans l'éditeur SQL de Supabase."
    ].join("\n")
  );
  process.exit(1);
}

const { summarizeUsage } = await import("../lib/usage-report.ts");
const { getBuiltinList } = await import("../lib/builtin-vocabulary.ts");
const { EXAMS } = await import("../lib/exams.ts");

const DAY_MS = 86_400_000;
const PAGE = 1000;
const FETCH_DAYS = 60;
const WINDOWS = [7, 30];

const ERRORS = {
  401: "Clé refusée (401) : vérifie USAGE_SERVICE_KEY.",
  403: "Accès refusé (403) : USAGE_SERVICE_KEY doit être la clé secrète (service_role), pas la clé publique.",
  404: "Introuvable (404) : la table usage_events n'existe pas, ou NEXT_PUBLIC_USAGE_URL est faux."
};

const fetchEvents = async (now) => {
  const since = new Date(now - FETCH_DAYS * DAY_MS).toISOString();
  const query = new URLSearchParams({
    select: "device,kind,format,locale,family,list_id,ended,build,at",
    at: `gte.${since}`,
    order: "at.asc,id.asc"
  });
  const events = [];

  for (let from = 0; ; ) {
    const response = await fetch(`${baseUrl}/rest/v1/usage_events?${query}`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Range: `${from}-${from + PAGE - 1}`
      }
    });
    // 416: the range starts past the last row, i.e. the end of the data.
    if (response.status === 416) {
      return events;
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        ERRORS[response.status] ??
          `Erreur Supabase ${response.status}${detail ? ` : ${detail.slice(0, 300)}` : ""}`
      );
    }
    const page = await response.json();
    if (page.length === 0) {
      return events;
    }
    events.push(...page);
    from += page.length;
  }
};

const pct = (share) => `${Math.round(share * 100)} %`;
const num = (n) => n.toLocaleString("fr-FR");
const one = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

// `mock:<exam>:<run>` (lib/mock-exams.ts) → « Examen blanc 1 (AMIRNET) »,
// « Examen complet (AMIRNET) », so each mock is its own row.
const mockLabel = (listId) => {
  const [, exam = "?", run = "?"] = listId.split(":");
  const examName = EXAMS[exam] ? exam.toUpperCase() : exam;
  const blanc = /^blanc-(\d+)$/.exec(run);
  const title = run === "complet" ? "Examen complet" : blanc ? `Examen blanc ${blanc[1]}` : `Examen blanc ${run}`;
  return `${title} (${examName})`;
};

const listLabel = (listId) => {
  if (listId === "local") return "Liste créée dans l'app";
  if (listId.startsWith("mock:")) return mockLabel(listId);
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
  const events = await fetchEvents(now);
  console.log(`Usage de Mila (${num(events.length)} événements anonymes sur ${FETCH_DAYS} jours)`);
  for (const days of WINDOWS) {
    print(summarizeUsage(events, new Date(now), days), days);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
