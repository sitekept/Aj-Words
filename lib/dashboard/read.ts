// Reads what students' devices wrote. The rules bound it, but a student can
// still store nonsense in their own documents: every field is checked again
// here, and nothing but plain text and bounded numbers goes further. Pure.

import {
  MAX_FIRST_NAME,
  MAX_MISSED_CARDS,
  MAX_SCORES,
  emptyDay,
  type DayDoc
} from "../account/model.ts";
import { isDay } from "./days.ts";

export interface StudentProfile {
  uid: string;
  /** Plain text typed or carried by the student: only ever shown as text. */
  firstName: string;
  /** ISO instants, or "" when unreadable. */
  createdAt: string;
  lastSeenAt: string;
  known: number;
  missed: number;
}

export interface StudentReport {
  id: string;
  cardId: string;
  answer: string;
  why: string;
  updatedAt: string;
}

type Raw = Record<string, unknown>;

const MAX_COUNT = 100_000;
const MAX_KEYS = 200;
const DAY_SECONDS = 86_400;

const asRecord = (value: unknown): Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Raw) : {};

const count = (value: unknown, max = MAX_COUNT): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.round(value)))
    : 0;

// Control and direction characters could reorder or hide the text around a name.
const text = (value: unknown, max: number): string =>
  typeof value === "string"
    ? [...value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("")
    : "";

const instant = (value: unknown): string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? new Date(Date.parse(value)).toISOString()
    : "";

const counts = (value: unknown, maxKeys: number): Record<string, number> =>
  Object.fromEntries(
    Object.entries(asRecord(value))
      .slice(0, maxKeys)
      .map(([key, n]) => [key.slice(0, 120), count(n)] as const)
      .filter(([, n]) => n > 0)
  );

export const readProfile = (uid: string, data: unknown): StudentProfile => {
  const raw = asRecord(data);
  return {
    uid,
    firstName: text(raw.firstName, MAX_FIRST_NAME),
    createdAt: instant(raw.createdAt),
    lastSeenAt: instant(raw.lastSeenAt),
    known: count(raw.known),
    missed: count(raw.missed)
  };
};

/** Null when the document names no day. */
export const readDay = (data: unknown): DayDoc | null => {
  const raw = asRecord(data);
  if (!isDay(raw.date)) {
    return null;
  }
  return {
    ...emptyDay(raw.date),
    answers: count(raw.answers),
    correct: count(raw.correct),
    wrong: count(raw.wrong),
    seconds: count(raw.seconds, DAY_SECONDS),
    sessions: count(raw.sessions),
    coach: count(raw.coach),
    lists: counts(raw.lists, MAX_KEYS),
    missed: counts(raw.missed, MAX_MISSED_CARDS),
    scores: (Array.isArray(raw.scores) ? raw.scores : [])
      .filter((score) => typeof score === "number" && Number.isFinite(score))
      .slice(0, MAX_SCORES)
      .map((score) => count(score, 100))
  };
};

export const readReport = (id: string, data: unknown): StudentReport => {
  const raw = asRecord(data);
  return {
    id,
    cardId: text(raw.cardId, 120),
    answer: text(raw.answer, 200),
    why: text(raw.why, 600),
    updatedAt: instant(raw.updatedAt)
  };
};
