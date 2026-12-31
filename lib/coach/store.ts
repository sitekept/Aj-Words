// What the coach keeps on the device: the student's agreement, the day's
// count, and the explanations received. Pure, storage injected; a storage
// failure never throws.
//
// The keys start with `mila.`, never `ajwords.v1.`: lib/locale.ts reads any key
// with that prefix as « an existing French tester ».
//
// Agreement and count belong to a person, and a phone can change hands, so
// both are kept per account id (which stays on the device).

import { COACH_PROMPT_VERSION, toPayload, type CoachRequest, type CoachVerdict } from "./prompt.ts";

export type CoachStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const COACH_CONSENT_KEY = "mila.coach.consent";
export const COACH_DAY_KEY = "mila.coach.day";
export const COACH_CACHE_KEY = "mila.coach.cache";
export const COACH_STORAGE_KEYS = [COACH_CONSENT_KEY, COACH_DAY_KEY, COACH_CACHE_KEY] as const;

export const COACH_DAILY_LIMIT = 15;
export const COACH_CACHE_LIMIT = 80;
/** Bumped when the agreement's text changes: everyone is asked again. */
export const COACH_CONSENT_VERSION = 2;
const MAX_OWNERS = 5;

export interface CoachExplanation {
  verdict: CoachVerdict;
  why: string;
  tip: string;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readJson = (store: CoachStore | null, key: string): unknown => {
  try {
    return JSON.parse(store?.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

const writeJson = (store: CoachStore | null, key: string, value: unknown): boolean => {
  try {
    if (!store) return false;
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/** `owner` moved to the end, the oldest owners dropped. */
const withOwner = <T>(owners: Record<string, T>, owner: string, value: T): Record<string, T> =>
  Object.fromEntries([
    ...Object.entries(owners).filter(([id]) => id !== owner).slice(1 - MAX_OWNERS),
    [owner, value]
  ]);

// — Agreement ————————————————————————————————————————————————

const readOwners = (store: CoachStore | null): Record<string, string> => {
  const saved = readJson(store, COACH_CONSENT_KEY);
  if (!isObject(saved) || saved.version !== COACH_CONSENT_VERSION || !isObject(saved.owners)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(saved.owners).filter((entry): entry is [string, string] =>
      typeof entry[1] === "string"
    )
  );
};

export const hasCoachConsent = (store: CoachStore | null, owner: string): boolean =>
  Boolean(owner) && Object.hasOwn(readOwners(store), owner);

/**
 * Saves the agreement, only when both boxes are ticked: sending to Google, and
 * being 18 or older and outside Europe (Google's terms). False: not saved, so nothing may be sent.
 */
export const giveCoachConsent = (
  store: CoachStore | null,
  owner: string,
  agreed: { google: boolean; adult: boolean },
  at: string
): boolean =>
  Boolean(owner) &&
  agreed.google === true &&
  agreed.adult === true &&
  writeJson(store, COACH_CONSENT_KEY, {
    version: COACH_CONSENT_VERSION,
    owners: withOwner(readOwners(store), owner, at)
  });

// — The day's count ——————————————————————————————————————————

const readCounts = (store: CoachStore | null, today: string): Record<string, number> => {
  const saved = readJson(store, COACH_DAY_KEY);
  if (!isObject(saved) || saved.day !== today || !isObject(saved.counts)) return {};
  return Object.fromEntries(
    Object.entries(saved.counts).filter(
      (entry): entry is [string, number] => Number.isInteger(entry[1]) && (entry[1] as number) >= 0
    )
  );
};

/** `today` is the local day, YYYY-MM-DD. */
export const coachCallsLeft = (store: CoachStore | null, owner: string, today: string): number =>
  Math.max(0, COACH_DAILY_LIMIT - (readCounts(store, today)[owner] ?? 0));

/**
 * Counts one call before it is sent. False: the limit is reached, or the count
 * cannot be saved, and then nothing would stop the sixteenth.
 */
export const takeCoachCall = (store: CoachStore | null, owner: string, today: string): boolean => {
  const counts = readCounts(store, today);
  const used = counts[owner] ?? 0;
  return (
    used < COACH_DAILY_LIMIT &&
    writeJson(store, COACH_DAY_KEY, { day: today, counts: withOwner(counts, owner, used + 1) })
  );
};

/** Gives back a call that Google never answered. */
export const returnCoachCall = (store: CoachStore | null, owner: string, today: string): void => {
  const counts = readCounts(store, today);
  const used = counts[owner] ?? 0;
  if (used > 0) {
    writeJson(store, COACH_DAY_KEY, { day: today, counts: withOwner(counts, owner, used - 1) });
  }
};

// — Explanations received —————————————————————————————————————

// cyrb53: short, and wide enough that 80 entries never collide in practice.
const hash = (text: string): string => {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

/**
 * Made from the texts themselves: a card edited in the bundle, the other
 * language or a new instruction asks again. The typed answer is not readable
 * in it.
 */
export const coachCacheKey = (request: CoachRequest, typed: boolean): string =>
  hash(`${COACH_PROMPT_VERSION}|${typed ? "typed" : "choice"}|${toPayload(request)}`);

type CacheEntry = [key: string, explanation: CoachExplanation];

const isExplanation = (value: unknown): value is CoachExplanation =>
  isObject(value) &&
  (value.verdict === "erreur" || value.verdict === "acceptable" || value.verdict === "rien") &&
  typeof value.why === "string" &&
  typeof value.tip === "string";

const readCache = (store: CoachStore | null): CacheEntry[] => {
  const saved = readJson(store, COACH_CACHE_KEY);
  return Array.isArray(saved)
    ? saved.filter(
        (entry): entry is CacheEntry =>
          Array.isArray(entry) && typeof entry[0] === "string" && isExplanation(entry[1])
      )
    : [];
};

export const readCoachCache = (store: CoachStore | null, key: string): CoachExplanation | null =>
  readCache(store).find(([saved]) => saved === key)?.[1] ?? null;

/**
 * Keeps the newest COACH_CACHE_LIMIT explanations. On a full storage, keeps
 * fewer rather than none: the student's lists share that space.
 */
export const writeCoachCache = (
  store: CoachStore | null,
  key: string,
  { verdict, why, tip }: CoachExplanation
): boolean => {
  let entries: CacheEntry[] = [
    ...readCache(store).filter(([saved]) => saved !== key),
    [key, { verdict, why, tip }] as CacheEntry
  ].slice(-COACH_CACHE_LIMIT);
  while (!writeJson(store, COACH_CACHE_KEY, entries)) {
    if (!store || entries.length <= 1) return false;
    entries = entries.slice(-Math.floor(entries.length / 2));
  }
  return true;
};

/** Everything the coach stored, for « Supprimer mes données ». */
export const clearCoachStorage = (store: CoachStore | null): void => {
  for (const key of COACH_STORAGE_KEYS) {
    try {
      store?.removeItem(key);
    } catch {
      // Nothing else to try: the storage itself refuses.
    }
  }
};
