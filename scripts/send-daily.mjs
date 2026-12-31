// The daily reminder: « Ta petite séance est prête ». To be run once an hour,
// from 9 h to 21 h everywhere (so, every hour); each person is written to in
// the hour they chose. The rules are in lib/send-daily.ts.
//
//   node scripts/send-daily.mjs             simulation: reads, counts, sends nothing
//   node scripts/send-daily.mjs --envoyer   really sends
//
// Both need MILA_SERVICE_ACCOUNT_FILE, the path of a service-account key that
// only the maintainer creates and keeps OUTSIDE this repository (it is public).
// Roles enough for it: « Cloud Datastore User » and « Firebase Cloud Messaging
// API Admin ». Without it, the simulation runs on invented devices.
//
// Prints counts only: never a name, an id or a device's address.

import { createSign } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { FIREBASE_CONFIG } from "../lib/account/firebase-config.ts";
import { createGoogleBackend, parseServiceAccount, runDaily } from "../lib/send-daily.ts";

const SEND_FLAG = "--envoyer";
const KEY_VARIABLE = "MILA_SERVICE_ACCOUNT_FILE";

const sign = (input, privateKey) =>
  createSign("RSA-SHA256").update(input).sign(privateKey, "base64url");

const readKey = (file) => {
  const repository = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
  let real;
  try {
    real = realpathSync(file);
  } catch {
    throw new Error(`Fichier de clé introuvable : vérifie ${KEY_VARIABLE}.`);
  }
  const inside = path.relative(repository, real);
  if (!inside.startsWith("..") && !path.isAbsolute(inside)) {
    throw new Error("La clé est dans le dépôt, qui est public : range-la ailleurs.");
  }
  return parseServiceAccount(readFileSync(real, "utf8"), FIREBASE_CONFIG.projectId);
};

/** Invented devices, all in this hour, to see the script work without a key. */
const exampleBackend = (now) => {
  const hour = now.getUTCHours();
  // The zone where it is 18 h now; « Etc/GMT-2 » means UTC+2.
  const ahead = ((18 - hour + 35) % 24) - 11;
  const tz = ahead === 0 ? "Etc/GMT" : `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`;
  const device = (uid, id, more = {}) => ({
    uid,
    id,
    updateTime: "",
    data: { token: "x", tz, hour: 18, locale: "fr", updatedAt: "", ...more }
  });
  const never = async () => {
    throw new Error("La simulation n'écrit rien.");
  };
  return {
    devices: async () => [
      device("a", "phone"),
      device("a", "tablet"),
      device("b", "phone", { locale: "he" }),
      device("c", "phone"),
      device("d", "phone", { hour: 9 })
    ],
    days: async (uid) => (uid === "c" ? [{ sessions: 1 }] : []),
    plan: async () => "",
    claim: never,
    send: never,
    forget: never
  };
};

const print = (report, send) => {
  const rows = [
    ["Appareils avec un rappel", report.devices],
    ["Personnes dont c'est l'heure", report.due],
    ["  laissées tranquilles, séance déjà faite", report.done],
    [send ? "Appareils prévenus" : "Appareils qui seraient prévenus", report.notified],
    ...(send
      ? [
          ["Appareils disparus, retirés", report.gone],
          ["Envois sans réponse sûre", report.failed]
        ]
      : [])
  ];
  const width = Math.max(...rows.map(([label]) => label.length));
  console.log(rows.map(([label, count]) => `${label.padEnd(width)}  ${count}`).join("\n"));
};

const main = async () => {
  const unknown = process.argv.slice(2).filter((argument) => argument !== SEND_FLAG);
  if (unknown.length > 0) {
    throw new Error(`Option inconnue. La seule option est ${SEND_FLAG}.`);
  }
  const send = process.argv.includes(SEND_FLAG);
  const file = process.env[KEY_VARIABLE];
  const now = new Date();

  if (!file) {
    if (send) {
      throw new Error(`Aucun envoi : ${KEY_VARIABLE} n'est pas défini.`);
    }
    console.log(`Simulation sur des appareils inventés (${KEY_VARIABLE} n'est pas défini).\n`);
    print(await runDaily(exampleBackend(now), { now, send: false }), false);
    return;
  }

  const backend = createGoogleBackend({
    account: readKey(file),
    fetch: (url, init) => fetch(url, init),
    sign,
    now: () => new Date()
  });
  console.log(send ? "Envoi réel.\n" : `Simulation : rien n'est envoyé (${SEND_FLAG} pour envoyer).\n`);
  print(await runDaily(backend, { now, send }), send);
};

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Erreur inconnue.");
  process.exitCode = 1;
}
