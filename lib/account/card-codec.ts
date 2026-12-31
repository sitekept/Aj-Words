// The progress of one list's cards, as the compact string kept in
// users/{uid}/progress/{listId}.cards (lib/account/model.ts). Pure.
//
// One string and not a map: a map would cost Firestore an index entry per
// field of every card, and firestore.rules can bound a string's length.
//
//   1|<card>;<card>;…      « 1 » is the version of the format
//   <card> = id,attempts,correct,wrong,correctStreak,wrongStreak,box,
//            updatedAt,dueAt,lastTestedAt,lastWrongAt,stability,difficulty
//
// Whole numbers are in base 36. `updatedAt` is in milliseconds; the other
// dates are relative to it (« = » the same instant, « +n » n whole days after,
// else a difference in milliseconds, empty when absent) because that is what
// the scheduler writes. Stability and difficulty keep every digit: rounded,
// the same card would differ on two devices and be rewritten for ever.
//
// `status` is never written: it is always derived from the box.

import type { VocabularyItem } from "@/types/vocabulary";
import { MAX_STABILITY } from "../fsrs.ts";
import { MAX_BOX } from "../srs.ts";

export type ProgressCard = Pick<
  VocabularyItem,
  | "id"
  | "attempts"
  | "correctCount"
  | "wrongCount"
  | "correctStreak"
  | "wrongStreak"
  | "box"
  | "updatedAt"
  | "dueAt"
  | "lastTestedAt"
  | "lastWrongAt"
  | "stability"
  | "difficulty"
>;

const VERSION_PREFIX = "1|";
const FIELD_COUNT = 13;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The largest instant a Date can hold. */
const MAX_TIME = 8.64e15;

/** Bundled cards are named `<listId>-term-NNN`: only NNN is written, after « ~ ». */
const idPrefix = (listId: string) => `${listId}-term-`;

const encodeId = (listId: string, id: string): string => {
  const prefix = idPrefix(listId);
  return id.startsWith(prefix)
    ? `~${encodeURIComponent(id.slice(prefix.length))}`
    : encodeURIComponent(id).replace(/^~/, "%7E");
};

const decodeId = (listId: string, text: string): string | null => {
  try {
    const id = text.startsWith("~")
      ? `${idPrefix(listId)}${decodeURIComponent(text.slice(1))}`
      : decodeURIComponent(text);
    return id && id !== idPrefix(listId) ? id : null;
  } catch {
    return null;
  }
};

const timeOf = (iso: string | undefined): number | null => {
  if (!iso) {
    return null;
  }
  const time = new Date(iso).getTime();
  return Number.isFinite(time) ? time : null;
};

const encodeCount = (value: number): string =>
  Number.isFinite(value) && value > 0 ? Math.floor(value).toString(36) : "0";

const encodeDate = (time: number | null, base: number): string => {
  if (time === null) {
    return "";
  }
  const difference = time - base;
  if (difference === 0) {
    return "=";
  }
  return difference > 0 && difference % DAY_MS === 0
    ? `+${(difference / DAY_MS).toString(36)}`
    : difference.toString(36);
};

const encodeCard = (listId: string, card: ProgressCard): string | null => {
  const updatedAt = timeOf(card.updatedAt);
  if (updatedAt === null || !card.id) {
    // Without a date the card cannot be merged with anything.
    return null;
  }
  const hasMemory =
    typeof card.stability === "number" &&
    typeof card.difficulty === "number" &&
    Number.isFinite(card.stability) &&
    Number.isFinite(card.difficulty);

  return [
    encodeId(listId, card.id),
    encodeCount(card.attempts),
    encodeCount(card.correctCount),
    encodeCount(card.wrongCount),
    encodeCount(card.correctStreak),
    encodeCount(card.wrongStreak),
    encodeCount(card.box),
    updatedAt.toString(36),
    encodeDate(timeOf(card.dueAt) ?? updatedAt, updatedAt),
    encodeDate(timeOf(card.lastTestedAt), updatedAt),
    encodeDate(timeOf(card.lastWrongAt), updatedAt),
    hasMemory ? String(card.stability) : "",
    hasMemory ? String(card.difficulty) : ""
  ].join(",");
};

/**
 * The cards of `listId` as one string. Sorted by id, so the same cards always
 * give the same string whatever their order: the sync compares strings to know
 * whether there is anything to write.
 */
export const encodeCards = (
  listId: string,
  cards: readonly ProgressCard[]
): string => {
  const sorted = [...cards].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const encoded = sorted
    .map((card) => encodeCard(listId, card))
    .filter((card): card is string => card !== null);
  return encoded.length ? `${VERSION_PREFIX}${encoded.join(";")}` : "";
};

const decodeInteger = (text: string): number | null => {
  if (!/^-?[0-9a-z]{1,11}$/.test(text)) {
    return null;
  }
  const value = parseInt(text, 36);
  return Number.isSafeInteger(value) ? value : null;
};

const decodeCount = (text: string): number | null => {
  const value = decodeInteger(text);
  return value === null || value < 0 ? null : value;
};

const isoOf = (time: number | null): string | null =>
  time !== null && Math.abs(time) <= MAX_TIME ? new Date(time).toISOString() : null;

/** undefined: absent, null: unreadable. */
const decodeDate = (text: string, base: number): string | null | undefined => {
  if (text === "") {
    return undefined;
  }
  if (text === "=") {
    return isoOf(base);
  }
  if (text.startsWith("+")) {
    const days = decodeCount(text.slice(1));
    return days === null ? null : isoOf(base + days * DAY_MS);
  }
  const difference = decodeInteger(text);
  return difference === null ? null : isoOf(base + difference);
};

const decodeMemory = (stability: string, difficulty: string) => {
  if (stability === "" && difficulty === "") {
    return {};
  }
  const s = Number(stability);
  const d = Number(difficulty);
  return stability !== "" &&
    difficulty !== "" &&
    s > 0 &&
    s <= MAX_STABILITY &&
    d >= 1 &&
    d <= 10
    ? { stability: s, difficulty: d }
    : null;
};

const decodeCard = (listId: string, text: string): ProgressCard | null => {
  const fields = text.split(",");
  if (fields.length !== FIELD_COUNT) {
    return null;
  }
  const id = decodeId(listId, fields[0]);
  const counts = fields.slice(1, 7).map(decodeCount);
  const updated = decodeInteger(fields[7]);
  const updatedAt = isoOf(updated);
  if (id === null || updated === null || updatedAt === null || counts.includes(null)) {
    return null;
  }
  const [attempts, correctCount, wrongCount, correctStreak, wrongStreak, box] =
    counts as number[];
  const dueAt = decodeDate(fields[8], updated);
  const lastTestedAt = decodeDate(fields[9], updated);
  const lastWrongAt = decodeDate(fields[10], updated);
  const memory = decodeMemory(fields[11], fields[12]);
  if (!dueAt || lastTestedAt === null || lastWrongAt === null || !memory || box > MAX_BOX) {
    return null;
  }

  // Absent fields stay absent: normalizeItem reads a present one as progress.
  return {
    id,
    attempts,
    correctCount,
    wrongCount,
    correctStreak,
    wrongStreak,
    box,
    updatedAt,
    dueAt,
    ...(lastTestedAt ? { lastTestedAt } : {}),
    ...(lastWrongAt ? { lastWrongAt } : {}),
    ...memory
  };
};

/**
 * The cards of a stored string; a damaged card is dropped, the others are
 * kept. **null** when the string as a whole is not in a format this build
 * knows (written by a newer one): the caller must then leave it alone — read
 * as « no cards », it would be overwritten.
 */
export const decodeCards = (listId: string, text: unknown): ProgressCard[] | null => {
  if (text === "") {
    return [];
  }
  if (typeof text !== "string" || !text.startsWith(VERSION_PREFIX)) {
    return null;
  }
  const byId = new Map<string, ProgressCard>();
  for (const part of text.slice(VERSION_PREFIX.length).split(";")) {
    const card = decodeCard(listId, part);
    if (card && !byId.has(card.id)) {
      byId.set(card.id, card);
    }
  }
  return [...byId.values()];
};

/** Date of the most recent change among `cards`, in ms (0 without any). */
export const newestChange = (cards: readonly ProgressCard[]): number =>
  cards.reduce((newest, card) => Math.max(newest, timeOf(card.updatedAt) ?? 0), 0);

/** Known = last answer right, missed = last answer wrong; a new card is neither. */
export const progressCounts = (
  cards: readonly Pick<ProgressCard, "attempts" | "wrongStreak">[]
): { known: number; missed: number } => {
  let known = 0;
  let missed = 0;
  for (const card of cards) {
    if (card.attempts > 0) {
      if (card.wrongStreak > 0) {
        missed += 1;
      } else {
        known += 1;
      }
    }
  }
  return { known, missed };
};
