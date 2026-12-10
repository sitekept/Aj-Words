// `npm run stats` — how many people used AJ Words over the last 10, 20 and 30
// days, read from Vercel Web Analytics (collected on the production deployment
// only, see lib/analytics.ts).
//
// Needs, in .env.local (never NEXT_PUBLIC_: the token must not reach the app):
//   VERCEL_ANALYTICS_TOKEN  Vercel → Account Settings → Tokens
//   VERCEL_PROJECT_ID       Project → Settings → General → Project ID
//   VERCEL_TEAM_ID          only if the project belongs to a team
//
// Vercel identifies a visitor by a hash discarded after 24 h, so a student who
// comes back on several days may count more than once: the figures are an
// estimate of unique visitors, not an exact head count. Offline PWA use is not
// counted. The Hobby plan keeps one month of data.

import { existsSync } from "node:fs";
import process from "node:process";

const ENV_FILE = new URL("../.env.local", import.meta.url);
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const token = process.env.VERCEL_ANALYTICS_TOKEN;
const projectId = process.env.VERCEL_PROJECT_ID;
const teamId = process.env.VERCEL_TEAM_ID;

if (!token || !projectId) {
  console.error(
    [
      "Il manque la configuration pour lire les statistiques.",
      "Ajoute dans .env.local :",
      "  VERCEL_ANALYTICS_TOKEN=…   (Vercel → Account Settings → Tokens)",
      "  VERCEL_PROJECT_ID=…        (Projet → Settings → General → Project ID)",
      "  VERCEL_TEAM_ID=…           (seulement si le projet appartient à une équipe)",
      "Et active Web Analytics : Vercel → projet → onglet Analytics → Enable."
    ].join("\n")
  );
  process.exit(1);
}

const DAY_MS = 86_400_000;
const WINDOWS = [10, 20, 30];

const ERRORS = {
  401: "Token refusé (401) : vérifie VERCEL_ANALYTICS_TOKEN.",
  402: "Plan Vercel insuffisant pour cette requête (402).",
  403: "Accès refusé (403) : token invalide, ou sans accès à ce projet / cette équipe (VERCEL_TEAM_ID ?).",
  404: "Introuvable (404) : Web Analytics n'est pas activé sur ce projet, ou VERCEL_PROJECT_ID / VERCEL_TEAM_ID est faux."
};

const countSince = async (days, now) => {
  const params = new URLSearchParams({
    projectId,
    since: String(now - days * DAY_MS),
    until: String(now),
    filter: "environment eq 'production'"
  });
  if (teamId) {
    params.set("teamId", teamId);
  }

  const response = await fetch(
    `https://api.vercel.com/v1/query/web-analytics/visits/count?${params}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      ERRORS[response.status] ??
        `Erreur Vercel ${response.status}${detail ? ` : ${detail.slice(0, 300)}` : ""}`
    );
  }

  const body = await response.json();
  return {
    visitors: Number(body?.data?.visitors ?? 0),
    pageviews: Number(body?.data?.pageviews ?? 0)
  };
};

const format = (n) => n.toLocaleString("fr-FR");
const pageviewsLabel = (n) => `${format(n)} ${n <= 1 ? "page vue" : "pages vues"}`;

try {
  const now = Date.now();
  const results = await Promise.all(WINDOWS.map((days) => countSince(days, now)));
  const width = Math.max(...results.map((r) => format(r.visitors).length));

  console.log("Utilisateurs (visiteurs uniques, estimation Vercel Web Analytics)\n");
  WINDOWS.forEach((days, index) => {
    const { visitors, pageviews } = results[index];
    console.log(
      `  ${String(days).padStart(2)} derniers jours : ${format(visitors).padStart(width)}   (${pageviewsLabel(pageviews)})`
    );
  });
  console.log(
    "\nEstimation : un même élève revenu plusieurs jours peut compter plusieurs fois ;" +
      "\nl'usage hors ligne n'est pas compté ; le plan Hobby garde un mois de données."
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
