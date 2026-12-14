// Shared by `npm run usage` and `npm run usage:*`: the configuration, the read
// of the usage_events table, and the maintainer's own devices to leave out.
// The service key is read from .env.local and only ever sent to Supabase.

import { existsSync, readFileSync } from "node:fs";
import process from "node:process";

const ENV_FILE = new URL("../.env.local", import.meta.url);
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const { DAY_MS, USAGE_FETCH_DAYS } = await import("../lib/usage-report.ts");
const { parseIgnoredDevices } = await import("../lib/usage-export.ts");

/** Local, ignored by git: data files for the dashboard and the list of own devices. */
export const USAGE_DIR = new URL("../.usage/", import.meta.url);
export const IGNORED_FILE = new URL("appareils-ignores.txt", USAGE_DIR);

const baseUrl = process.env.NEXT_PUBLIC_USAGE_URL?.replace(/\/+$/, "");
const serviceKey = process.env.USAGE_SERVICE_KEY;

const PAGE = 1000;

const ERRORS = {
  401: "Clé refusée (401) : vérifie USAGE_SERVICE_KEY.",
  403: "Accès refusé (403) : USAGE_SERVICE_KEY doit être la clé secrète (service_role), pas la clé publique.",
  404: "Introuvable (404) : la table usage_events n'existe pas, ou NEXT_PUBLIC_USAGE_URL est faux."
};

/** Exits with a French message when .env.local lacks what the read needs. */
export const requireUsageConfig = () => {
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
};

/** Every event of the last USAGE_FETCH_DAYS days, oldest first. */
export const fetchEvents = async (now) => {
  const since = new Date(now - USAGE_FETCH_DAYS * DAY_MS).toISOString();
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

/** The device ids of .usage/appareils-ignores.txt; none when the file is absent. */
export const readIgnoredDevices = () =>
  existsSync(IGNORED_FILE) ? parseIgnoredDevices(readFileSync(IGNORED_FILE, "utf8")) : [];
