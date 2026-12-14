// The local side of the private usage dashboard (a Claude artifact). Three
// commands, all on the maintainer's Mac:
//
//   npm run usage:data      read the table, leave out the maintainer's own
//                           devices, replace every device id by a number, and
//                           write the dashboard's data files into .usage/
//   npm run usage:devices   list the devices (first and last visit) to spot
//                           one's own; `-- ignore <n>` adds device n to
//                           .usage/appareils-ignores.txt, `-- unignore <n>` removes it
//   npm run usage:page      write the page's script (the report's own code,
//                           types stripped) into .usage/calcul.js
//
// .usage/ is ignored by git: usage data and device ids never reach a commit.
// The service key stays in .env.local (see scripts/usage-source.mjs).

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import process from "node:process";
import {
  fetchEvents,
  IGNORED_FILE,
  readIgnoredDevices,
  requireUsageConfig,
  USAGE_DIR
} from "./usage-source.mjs";

const { USAGE_FETCH_DAYS } = await import("../lib/usage-report.ts");
const { anonymizeEvents, buildCatalogue, listDevices } = await import("../lib/usage-export.ts");
const { buildPageScript } = await import("../lib/usage-page-script.ts");

const out = (name) => new URL(name, USAGE_DIR);
const writeJson = (name, value) => writeFileSync(out(name), `${JSON.stringify(value)}\n`);
const num = (n) => n.toLocaleString("fr-FR");
const when = (iso) =>
  new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

const SCRIPT_META = [
  { label: "Produit par", value: "npm run usage:data (scripts/usage-dashboard.mjs)" },
  { label: "Source", value: "table usage_events de Mila, lue sur le Mac du mainteneur" }
];

const writeData = async () => {
  requireUsageConfig();
  const { builtinListsFor } = await import("../lib/builtin-vocabulary.ts");
  const { EXAM_IDS } = await import("../lib/exams.ts");

  const now = new Date();
  const all = await fetchEvents(now.getTime());
  const ignored = readIgnoredDevices();
  const events = anonymizeEvents(all, ignored);
  const catalogue = buildCatalogue(builtinListsFor("fr"), EXAM_IDS);
  const devices = new Set(events.map((event) => event.device)).size;
  const allDevices = listDevices(all, ignored);
  const ignoredSeen = allDevices.filter((device) => device.ignored).length;

  writeJson("evenements.json", { rows: events, meta: SCRIPT_META });
  writeJson("listes.json", { rows: catalogue, meta: SCRIPT_META });
  writeJson("etat.json", {
    rows: [
      {
        genere_le: now.toISOString(),
        jours_lus: USAGE_FETCH_DAYS,
        evenements: events.length,
        appareils: devices,
        appareils_ignores: ignoredSeen
      }
    ],
    meta: SCRIPT_META
  });

  console.log(
    [
      `Données écrites dans .usage/ (${when(now.toISOString())}, ${now.toISOString()})`,
      `  ${num(events.length)} événements, ${num(devices)} appareils, sur ${USAGE_FETCH_DAYS} jours`,
      `  ${num(ignoredSeen)} de tes appareils ignorés (${num(all.length - events.length)} événements écartés)`,
      `  ${num(catalogue.length)} lignes au catalogue (listes, examens blancs, liste locale)`,
      "Fichiers : .usage/evenements.json, .usage/listes.json, .usage/etat.json"
    ].join("\n")
  );
};

const HEADER = "# Tes appareils, à ne pas compter dans les stats de Mila.\n# Un identifiant par ligne ; ce fichier reste sur ton Mac (ignoré par git).\n";

const showDevices = async (action, target) => {
  requireUsageConfig();
  const all = await fetchEvents(Date.now());
  let ignored = readIgnoredDevices();
  let devices = listDevices(all, ignored);

  if (action === "ignore" || action === "unignore") {
    const index = Number(target);
    const device = devices[index - 1];
    if (!Number.isInteger(index) || !device) {
      console.error(`Numéro inconnu : ${target ?? "(vide)"}. Lance « npm run usage:devices » pour voir les numéros.`);
      process.exit(1);
    }
    ignored =
      action === "ignore"
        ? [...new Set([...ignored, device.device])]
        : ignored.filter((id) => id !== device.device);
    mkdirSync(USAGE_DIR, { recursive: true });
    writeFileSync(IGNORED_FILE, `${HEADER}${ignored.join("\n")}${ignored.length > 0 ? "\n" : ""}`);
    devices = listDevices(all, ignored);
    console.log(
      action === "ignore"
        ? `L'appareil ${index} est maintenant ignoré.`
        : `L'appareil ${index} est de nouveau compté.`
    );
  } else if (action !== undefined) {
    console.error("Usage : npm run usage:devices [-- ignore <numéro> | -- unignore <numéro>]");
    process.exit(1);
  }

  console.log(`\nAppareils vus sur ${USAGE_FETCH_DAYS} jours (heures de ce Mac) :\n`);
  if (devices.length === 0) {
    console.log("  Aucun.");
  }
  devices.forEach((device, i) => {
    console.log(
      [
        `  ${String(i + 1).padStart(2)}. ${device.ignored ? "[IGNORÉ] " : ""}${device.device}`,
        `      première visite ${when(device.first)} · dernière ${when(device.last)}`,
        `      ${num(device.activeDays)} jour(s) actif(s) · ${num(device.events)} événement(s) · ${num(device.exercises)} exercice(s) · ${device.locales.join(", ")}`
      ].join("\n")
    );
  });
  console.log(
    "\nPour ignorer un appareil : npm run usage:devices -- ignore <numéro>\n" +
      "Ces numéros ne valent que pour cette liste ; la page publiée a les siens."
  );
};

const writePage = () => {
  const read = (name) => readFileSync(new URL(`../lib/${name}`, import.meta.url), "utf8");
  const script = buildPageScript(
    [read("usage-report.ts"), read("usage-dashboard.ts")],
    (code) => stripTypeScriptTypes(code)
  );
  writeFileSync(out("calcul.js"), script);
  console.log(`Script de la page écrit : .usage/calcul.js (${num(script.length)} caractères)`);
};

const [command = "data", action, target] = process.argv.slice(2);

try {
  if (!existsSync(USAGE_DIR)) {
    mkdirSync(USAGE_DIR, { recursive: true });
  }
  if (command === "data") {
    await writeData();
  } else if (command === "devices") {
    await showDevices(action, target);
  } else if (command === "page") {
    writePage();
  } else {
    console.error("Commandes : data, devices, page.");
    process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
