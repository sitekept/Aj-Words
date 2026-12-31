// Made-up students for `/tableau?demo=1`, so the page can be tried without an
// account and without touching anyone's data. The page says « Chiffres
// simulés » the whole time. Always the same figures for a given day. Pure.

import { emptyDay, type DayDoc } from "../account/model.ts";
import { AUDIENCE_DAYS, type Audience } from "./audience.ts";
import { lastDays, noonOf, shiftDay } from "./days.ts";
import type { StudentProfile, StudentReport } from "./read.ts";

const NAMES = ["Noa", "Yoni", "Léa", "דנה", "Maxime-Alexandre", "Tamar", "Ilan", "Sarah", ""];
// Real bundled lists, so that titles and cards can be shown.
const LISTS = [
  "amirnet-mots-01-v2",
  "yael-milot-kishur-v2",
  "perso-micro-elasticites",
  "perso-stats-dispersion",
  "local"
];

/** A small repeatable sequence between 0 and 1. */
const sequence = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

export interface DemoData {
  profiles: StudentProfile[];
  days: Map<string, DayDoc[]>;
  reports: Map<string, StudentReport[]>;
}

export const demoStudents = (today: string): DemoData => {
  const data: DemoData = { profiles: [], days: new Map(), reports: new Map() };
  NAMES.forEach((firstName, index) => {
    const random = sequence(index * 7919 + 17);
    const uid = `demo-${index + 1}`;
    const age = 3 + index * 5;
    const silent = index === NAMES.length - 1 ? 12 : index % 3;
    const days: DayDoc[] = [];
    let known = 0;
    let missedCards = 0;
    for (let back = Math.min(age, 40); back >= silent; back -= 1) {
      if (random() < 0.35 && back !== silent) {
        continue;
      }
      const answers = 8 + Math.floor(random() * 45);
      const correct = Math.round(answers * (0.5 + random() * 0.45));
      const list = LISTS[Math.floor(random() * LISTS.length)];
      const missed =
        list === "local"
          ? {}
          : { [`${list}-term-00${1 + Math.floor(random() * 4)}`]: Math.max(1, answers - correct) };
      days.push({
        ...emptyDay(shiftDay(today, -back)),
        answers,
        correct,
        wrong: answers - correct,
        seconds: answers * (9 + Math.floor(random() * 12)),
        sessions: 1 + Math.floor(random() * 3),
        coach: Math.floor(random() * 3),
        lists: { [list]: answers },
        missed,
        scores: [Math.round((correct / answers) * 100)]
      });
      known += Math.round(correct / 3);
      missedCards += Math.round((answers - correct) / 3);
    }
    data.days.set(uid, days);
    data.profiles.push({
      uid,
      firstName,
      createdAt: noonOf(shiftDay(today, -age)),
      lastSeenAt: noonOf(shiftDay(today, -silent)),
      known,
      missed: missedCards
    });
  });
  data.reports.set("demo-1", [
    {
      id: "demo-report",
      cardId: `${LISTS[0]}-term-001`,
      answer: "réponse choisie (exemple)",
      why: "Explication simulée, signalée par l'élève.",
      updatedAt: noonOf(today)
    }
  ]);
  return data;
};

export const demoAudience = (today: string): Audience => {
  const random = sequence(4242);
  const byDay = lastDays(today, AUDIENCE_DAYS).map((day, index) => ({
    day,
    value: 6 + Math.floor(index / 3) + Math.floor(random() * 9)
  }));
  return {
    current: { visitors: 74, newVisitors: 31, visits: 268, seconds: 412 },
    previous: { visitors: 61, newVisitors: 40, visits: 201, seconds: 385 },
    byDay,
    countries: [
      { id: "IL", value: 66 },
      { id: "FR", value: 7 },
      { id: "(not set)", value: 1 }
    ],
    devices: [
      { id: "mobile", value: 58 },
      { id: "desktop", value: 14 },
      { id: "tablet", value: 2 }
    ],
    events: [
      { id: "list_open", value: 512 },
      { id: "exercise_done", value: 301 },
      { id: "study_start", value: 240 },
      { id: "coach_open", value: 63 },
      { id: "daily_done", value: 48 }
    ]
  };
};
