import test from "node:test";
import assert from "node:assert/strict";
import { dashboardView, filterEvents, listDetail, meanDaysBetweenVisits } from "./usage-dashboard.ts";
import {
  anonymizeEvents,
  buildCatalogue,
  dropIgnoredDevices,
  listDevices,
  mockLabel,
  parseIgnoredDevices
} from "./usage-export.ts";
import { summarizeUsage } from "./usage-report.ts";
import type { UsageEvent } from "./usage-events.ts";

const NOW = new Date("2026-12-14T12:00:00Z");
const EXAMS = ["amirnet", "yael"];
const NO_FILTER = { locale: "", family: "" };

const event = (over: Partial<UsageEvent>): UsageEvent => ({
  device: "device-aaaa",
  kind: "open",
  format: null,
  locale: "fr",
  family: null,
  list_id: null,
  ended: null,
  build: "test",
  at: "2026-12-14T08:00:00Z",
  ...over
});

const start = (over: Partial<UsageEvent>): UsageEvent =>
  event({ kind: "exercise_start", format: "written", family: "amirnet", list_id: "a1", ...over });

const end = (over: Partial<UsageEvent>): UsageEvent =>
  start({ kind: "exercise_end", ended: "finished", ...over });

const CATALOGUE = buildCatalogue(
  [
    { id: "a1", title: "Amirnet 1", exam: "amirnet" },
    { id: "a2", title: "Amirnet 2", exam: "amirnet" },
    { id: "y1", title: "Yael 1", exam: "yael" },
    { id: "p1", title: "Cours 1", exam: null }
  ],
  EXAMS
);

// A small world: three devices, two languages, three families, several days.
const WORLD: UsageEvent[] = [
  event({ device: "device-aaaa", at: "2026-12-01T09:00:00Z" }),
  start({ device: "device-aaaa", at: "2026-12-01T09:01:00Z" }),
  end({ device: "device-aaaa", at: "2026-12-01T09:05:00Z" }),
  event({ device: "device-aaaa", at: "2026-12-04T09:00:00Z" }),
  start({ device: "device-aaaa", at: "2026-12-04T09:01:00Z", format: "flashcards" }),
  event({ device: "device-aaaa", at: "2026-12-14T09:00:00Z" }),
  start({ device: "device-aaaa", at: "2026-12-14T09:02:00Z", list_id: "y1", family: "yael" }),
  event({ device: "device-bbbb", at: "2026-12-10T10:00:00Z", locale: "he" }),
  start({ device: "device-bbbb", at: "2026-12-10T10:01:00Z", locale: "he" }),
  start({ device: "device-bbbb", at: "2026-12-12T10:01:00Z", locale: "he", list_id: "p1", family: "perso", format: "choice" }),
  end({ device: "device-bbbb", at: "2026-12-12T10:09:00Z", locale: "he", list_id: "p1", family: "perso", format: "choice", ended: "left" }),
  event({ device: "device-cccc", at: "2026-11-01T10:00:00Z" }),
  start({ device: "device-cccc", at: "2026-12-13T10:00:00Z", list_id: "mock:amirnet:blanc-1", format: "mock" }),
  start({ device: "device-cccc", at: "2026-12-13T11:00:00Z", list_id: "local", family: "perso", format: "mixed" })
];

test("parseIgnoredDevices reads one id per line, comments and blanks aside", () => {
  assert.deepEqual(
    parseIgnoredDevices("# mes appareils\n\n  device-aaaa  # Chrome du Mac\r\ndevice-bbbb\ndevice-aaaa\n"),
    ["device-aaaa", "device-bbbb"]
  );
  assert.deepEqual(parseIgnoredDevices(""), []);
});

test("dropIgnoredDevices removes every event of an ignored device", () => {
  const kept = dropIgnoredDevices(WORLD, ["device-aaaa"]);
  assert.equal(kept.length, WORLD.length - 7);
  assert.ok(kept.every((e) => e.device !== "device-aaaa"));
  assert.equal(dropIgnoredDevices(WORLD, []), WORLD);
});

test("listDevices gives first and last visit, oldest first, and flags the ignored", () => {
  const devices = listDevices(WORLD, ["device-bbbb"]);
  assert.deepEqual(devices.map((d) => d.device), ["device-cccc", "device-aaaa", "device-bbbb"]);
  const a = devices[1];
  assert.equal(a.first, "2026-12-01T09:00:00Z");
  assert.equal(a.last, "2026-12-14T09:02:00Z");
  assert.equal(a.events, 7);
  assert.equal(a.activeDays, 3);
  assert.equal(a.exercises, 3);
  assert.deepEqual(a.locales, ["fr"]);
  assert.equal(a.ignored, false);
  assert.equal(devices[2].ignored, true);
});

test("anonymizeEvents never lets a device id or a build through", () => {
  const rows = anonymizeEvents(WORLD, []);
  const text = JSON.stringify(rows);
  assert.ok(!text.includes("device-"));
  assert.ok(!text.includes("build"));
  assert.ok(!text.includes("test"));
  assert.deepEqual([...new Set(rows.map((r) => r.device))].sort(), ["1", "2", "3"]);
  // Numbered in the order first seen: cccc (Nov 1), aaaa (Dec 1), bbbb (Dec 10).
  assert.equal(rows.find((r) => r.at === "2026-11-01T10:00:00Z")?.device, "1");
  assert.equal(rows.find((r) => r.at === "2026-12-01T09:00:00Z")?.device, "2");
  assert.equal(rows.find((r) => r.at === "2026-12-10T10:00:00Z")?.device, "3");
});

test("anonymizeEvents drops ignored devices, duplicates and unreadable dates", () => {
  const rows = anonymizeEvents(
    [...WORLD, WORLD[0], event({ device: "device-dddd", at: "not a date" })],
    ["device-cccc"]
  );
  assert.equal(rows.length, WORLD.length - 3);
  assert.deepEqual([...new Set(rows.map((r) => r.device))].sort(), ["1", "2"]);
});

test("the figures on anonymized events equal the report on the raw ones", () => {
  for (const days of [7, 30, 90]) {
    assert.deepEqual(
      summarizeUsage(anonymizeEvents(WORLD, []), NOW, days),
      summarizeUsage(WORLD, NOW, days)
    );
    assert.deepEqual(
      dashboardView(anonymizeEvents(WORLD, []), NOW, days, NO_FILTER, CATALOGUE).summary,
      summarizeUsage(WORLD, NOW, days)
    );
    assert.deepEqual(
      summarizeUsage(anonymizeEvents(WORLD, ["device-aaaa"]), NOW, days),
      summarizeUsage(dropIgnoredDevices(WORLD, ["device-aaaa"]), NOW, days)
    );
  }
});

test("mockLabel names each mock exam", () => {
  assert.equal(mockLabel("mock:amirnet:blanc-2", EXAMS), "Examen blanc 2 (AMIRNET)");
  assert.equal(mockLabel("mock:yael:complet", EXAMS), "Examen complet (YAEL)");
  assert.equal(mockLabel("mock:autre:x", EXAMS), "Examen blanc x (autre)");
  assert.equal(mockLabel("mock:course:micro-2026-a", EXAMS), "Examen micro-2026-a");
});

test("buildCatalogue holds the lists, every mock exam and the local row", () => {
  assert.equal(CATALOGUE.length, 4 + 8 + 1);
  assert.deepEqual(CATALOGUE[3], { id: "p1", titre: "Cours 1", famille: "perso", genre: "liste" });
  assert.deepEqual(CATALOGUE[4], {
    id: "mock:amirnet:blanc-1",
    titre: "Examen blanc 1 (AMIRNET)",
    famille: "amirnet",
    genre: "examen blanc"
  });
  assert.equal(CATALOGUE.at(-1)?.id, "local");
  assert.equal(new Set(CATALOGUE.map((row) => row.id)).size, CATALOGUE.length);
});

test("filterEvents keeps a language, or the exercises of a family", () => {
  assert.equal(filterEvents(WORLD, NO_FILTER).length, WORLD.length);
  assert.ok(filterEvents(WORLD, { locale: "he", family: "" }).every((e) => e.locale === "he"));
  assert.equal(filterEvents(WORLD, { locale: "he", family: "" }).length, 4);
  const perso = filterEvents(WORLD, { locale: "", family: "perso" });
  assert.equal(perso.length, 3);
  assert.ok(perso.every((e) => e.kind !== "open"));
  assert.equal(filterEvents(WORLD, { locale: "fr", family: "perso" }).length, 1);
});

test("dashboardView counts devices under any filter", () => {
  const all = dashboardView(WORLD, NOW, 30, NO_FILTER, CATALOGUE);
  assert.equal(all.summary.devices, 3);
  assert.equal(all.summary.newDevices, 2);
  assert.equal(all.summary.exercises, 7);

  const he = dashboardView(WORLD, NOW, 30, { locale: "he", family: "" }, CATALOGUE);
  assert.equal(he.summary.devices, 1);
  assert.equal(he.summary.exercises, 2);

  const amirnet7 = dashboardView(WORLD, NOW, 7, { locale: "", family: "amirnet" }, CATALOGUE);
  assert.equal(amirnet7.summary.devices, 2);
  assert.equal(amirnet7.summary.exercises, 2);
  assert.deepEqual(amirnet7.formats, [
    { format: "mock", exercices: 1 },
    { format: "written", exercices: 1 }
  ]);
});

test("dashboardView ranks every list, zeros included, with its devices", () => {
  const { lists } = dashboardView(WORLD, NOW, 30, NO_FILTER, CATALOGUE);
  assert.equal(lists.length, CATALOGUE.length);
  assert.deepEqual(
    lists.slice(0, 5).map((row) => [row.id, row.exercices, row.appareils]),
    [
      ["a1", 3, 2],
      ["y1", 1, 1],
      ["p1", 1, 1],
      ["mock:amirnet:blanc-1", 1, 1],
      ["local", 1, 1]
    ]
  );
  // The zeros follow, in catalogue order.
  assert.deepEqual(lists.slice(5, 7).map((row) => [row.id, row.exercices]), [
    ["a2", 0],
    ["mock:amirnet:blanc-2", 0]
  ]);
});

test("dashboardView shows only the selected family's lists, plus what was used", () => {
  const { lists } = dashboardView(WORLD, NOW, 30, { locale: "", family: "perso" }, CATALOGUE);
  assert.deepEqual(lists.map((row) => row.id), ["p1", "local"]);
  const yael = dashboardView(WORLD, NOW, 30, { locale: "", family: "yael" }, CATALOGUE).lists;
  assert.deepEqual(yael.map((row) => row.id), [
    "y1",
    "mock:yael:blanc-1",
    "mock:yael:blanc-2",
    "mock:yael:blanc-3",
    "mock:yael:complet"
  ]);
});

test("dashboardView appends a list id the catalogue does not know", () => {
  const { lists } = dashboardView(
    [start({ list_id: "inconnue-v9" })],
    NOW,
    7,
    NO_FILTER,
    CATALOGUE
  );
  assert.deepEqual(lists[0], {
    id: "inconnue-v9",
    titre: "inconnue-v9",
    famille: "",
    genre: "liste",
    exercices: 1,
    appareils: 1
  });
});

test("meanDaysBetweenVisits averages the gaps between active days", () => {
  // aaaa: Dec 1, 4, 14 → 3 and 10; bbbb: Dec 10, 12 → 2; cccc: one day in the window.
  assert.equal(meanDaysBetweenVisits(WORLD, NOW, 30), 5);
  // Over 7 days only bbbb has two active days.
  assert.equal(meanDaysBetweenVisits(WORLD, NOW, 7), 2);
  assert.equal(meanDaysBetweenVisits([], NOW, 30), null);
  assert.equal(meanDaysBetweenVisits([event({})], NOW, 30), null);
  assert.equal(dashboardView(WORLD, NOW, 30, NO_FILTER, CATALOGUE).meanGapDays, 5);
});

test("listDetail gives a list's formats, languages, devices and days", () => {
  const detail = listDetail(WORLD, NOW, 30, NO_FILTER, "a1");
  assert.equal(detail.exercices, 3);
  assert.equal(detail.appareils, 2);
  assert.equal(detail.finishedShare, 1 / 3);
  assert.deepEqual(detail.formats, [
    { format: "written", exercices: 2 },
    { format: "flashcards", exercices: 1 }
  ]);
  assert.deepEqual(detail.langues, [
    { langue: "fr", exercices: 2 },
    { langue: "he", exercices: 1 }
  ]);
  assert.equal(detail.parJour.length, 30);
  assert.equal(detail.parJour.at(-1)?.jour, "2026-12-14");
  assert.equal(detail.parJour.find((d) => d.jour === "2026-12-01")?.exercices, 1);
  assert.equal(detail.parJour.reduce((sum, d) => sum + d.exercices, 0), 3);

  const he = listDetail(WORLD, NOW, 30, { locale: "he", family: "" }, "a1");
  assert.equal(he.exercices, 1);
  assert.equal(he.finishedShare, 0);

  const empty = listDetail(WORLD, NOW, 7, NO_FILTER, "a2");
  assert.equal(empty.exercices, 0);
  assert.equal(empty.appareils, 0);
  assert.equal(empty.finishedShare, 0);
  assert.equal(empty.parJour.length, 7);
});

test("the page script is this file with its types stripped: it runs as a classic script", async () => {
  const { stripTypeScriptTypes } = await import("node:module");
  const { readFileSync } = await import("node:fs");
  const { buildPageScript } = await import("./usage-page-script.ts");
  const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
  const script = buildPageScript(
    [read("./usage-report.ts"), read("./usage-dashboard.ts")],
    stripTypeScriptTypes
  );
  assert.ok(!/^\s*(import|export)\b/m.test(script));
  assert.ok(!/^\s*(\/\/|\/\*|\*)/m.test(script.split("\n").slice(1).join("\n")));
  assert.ok(!script.includes("anonymizeEvents"));
  const scope: { milaUsage?: Record<string, unknown> } = {};
  new Function("window", script)(scope);
  const api = scope.milaUsage as {
    summarizeUsage: typeof summarizeUsage;
    dashboardView: typeof dashboardView;
  };
  assert.deepEqual(api.summarizeUsage(WORLD, NOW, 30), summarizeUsage(WORLD, NOW, 30));
  assert.deepEqual(
    api.dashboardView(WORLD, NOW, 30, NO_FILTER, CATALOGUE),
    dashboardView(WORLD, NOW, 30, NO_FILTER, CATALOGUE)
  );
});
