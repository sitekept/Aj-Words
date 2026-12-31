// Whose progress is on this device, and what the account keeps here. Pure:
// the storage is injected (localStorage in the app).
//
// `mila.account.owner` names the account the live personal keys belong to;
// absent, they are nobody's. Another account never sees them: they are set
// aside as one copy, and come back when their owner does. Rule of every step
// below: a copy is written and read back BEFORE anything is erased, and a
// refusal leaves the device as it was.
//
// The keys start with `mila.account.` and not `ajwords.v1.`: lib/locale.ts
// takes any key of that prefix for an existing French tester.

import { DEMO_LIST_ID } from "../demo-list.ts";
import { BACKUP_PREFIX, type KeyValueStorage } from "../local-backup.ts";
import { parseDays, trimDays, type StoredDays } from "./day-counter.ts";

export const OWNER_KEY = "mila.account.owner";
/** The uid signed in here; absent once signed out (the owner stays). */
export const SESSION_KEY = "mila.account.session";
/** Google's id of the owner: the same person after their account was deleted elsewhere. */
export const PERSON_KEY = "mila.account.person";
/** A deletion under way, `{ uid, erased }`: resumed if it is cut short. */
export const DELETION_KEY = "mila.account.deletion";
export const DEVICE_KEY = "mila.account.device";
export const DIRTY_KEY = "mila.account.dirty";
export const PULL_KEY = "mila.account.pull";
export const DAYS_KEY = "mila.account.days";
export const PLAN_BASE_KEY = "mila.account.planBase";
/** `<prefix><uid>`, or `<prefix>local`, `<prefix>local.2`… for nobody's progress. */
export const PARKED_PREFIX = "mila.account.parked.";
/** Present only while a change of owner is under way. */
export const SWITCH_KEY = "mila.account.switch";

const LISTS_KEY = "worddeck.v1.lists";
const MOCK_RESULTS_KEY = "ajwords.v1.mockResults";

/**
 * What belongs to the student rather than to the device. NOT here, on
 * purpose: the language, the theme, the vowels, the anonymous usage events and
 * the device's own id. A new feature that stores something about the student
 * must add its key here, or the next account on this phone will see it.
 */
export const PERSONAL_KEYS: readonly string[] = [
  LISTS_KEY,
  "ajwords.v1.quizSessions",
  "ajwords.v1.flashcards",
  "ajwords.v1.ui",
  "ajwords.v1.exam",
  "ajwords.v1.quizPrefs",
  MOCK_RESULTS_KEY,
  // Written until Dec 2026, inert since, but still a study journal.
  "ajwords.v1.activityLog",
  "ajwords.v1.dailyGoal",
  // What this account has still to send, and how far it has read.
  DIRTY_KEY,
  PULL_KEY,
  DAYS_KEY,
  PLAN_BASE_KEY
];

/**
 * The same, for keys that carry a variable part or that belong to the exam
 * plan, the daily session and the coach (its consent and its answers included).
 */
export const PERSONAL_PREFIXES: readonly string[] = [
  BACKUP_PREFIX,
  "mila.plan",
  "mila.daily",
  "mila.coach"
];

export const isPersonalKey = (key: string): boolean =>
  PERSONAL_KEYS.includes(key) ||
  PERSONAL_PREFIXES.some((prefix) => key.startsWith(prefix));

const read = (storage: KeyValueStorage, key: string): string | null => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

/** Writes and reads back; false (never a throw) when the value is not there. */
const writeChecked = (storage: KeyValueStorage, key: string, value: string): boolean => {
  try {
    storage.setItem(key, value);
    return storage.getItem(key) === value;
  } catch {
    return false;
  }
};

const remove = (storage: KeyValueStorage, key: string) => {
  try {
    storage.removeItem(key);
  } catch {
    // Blocked storage: nothing was there to remove.
  }
};

export const readOwner = (storage: KeyValueStorage): string | null =>
  read(storage, OWNER_KEY) || null;

export const claimOwner = (storage: KeyValueStorage, uid: string): boolean =>
  writeChecked(storage, OWNER_KEY, uid);

export const readSession = (storage: KeyValueStorage): string | null =>
  read(storage, SESSION_KEY) || null;

export const writeSession = (storage: KeyValueStorage, uid: string | null): boolean => {
  if (uid === null) {
    remove(storage, SESSION_KEY);
    return true;
  }
  return writeChecked(storage, SESSION_KEY, uid);
};

export const readPerson = (storage: KeyValueStorage): string | null =>
  read(storage, PERSON_KEY) || null;

export const writePerson = (storage: KeyValueStorage, person: string) => {
  if (person) {
    writeChecked(storage, PERSON_KEY, person);
  } else {
    remove(storage, PERSON_KEY);
  }
};

export interface PendingDeletion {
  uid: string;
  /** The data is gone, only the account itself is left to delete. */
  erased: boolean;
}

export const readDeletion = (storage: KeyValueStorage): PendingDeletion | null => {
  const value = parse(read(storage, DELETION_KEY));
  return isRecord(value) && typeof value.uid === "string"
    ? { uid: value.uid, erased: value.erased === true }
    : null;
};

export const writeDeletion = (storage: KeyValueStorage, deletion: PendingDeletion | null) => {
  if (deletion) {
    writeChecked(storage, DELETION_KEY, JSON.stringify(deletion));
  } else {
    remove(storage, DELETION_KEY);
  }
};

const DEVICE_ID = /^[A-Za-z0-9-]{8,40}$/;

/** This device's id in the account; not the anonymous usage events' one, so the two never meet. */
export const readDeviceId = (storage: KeyValueStorage, create: () => string): string => {
  const stored = read(storage, DEVICE_KEY);
  if (stored && DEVICE_ID.test(stored)) {
    return stored;
  }
  const id = create();
  writeChecked(storage, DEVICE_KEY, id);
  return id;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parse = (raw: string | null): unknown => {
  try {
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return undefined;
  }
};

/**
 * Is there anything here worth asking about before an account takes it? An
 * answer given, a finished series, a mock exam result, a list of the
 * student's own. Unreadable lists count: better one question too many.
 */
export const hasLocalProgress = (storage: KeyValueStorage): boolean => {
  const lists = parse(read(storage, LISTS_KEY));
  if (lists === undefined) {
    return true;
  }
  const results = parse(read(storage, MOCK_RESULTS_KEY));
  if (isRecord(results) && Object.keys(results).length > 0) {
    return true;
  }
  return (
    Array.isArray(lists) &&
    lists.some((list) => {
      if (!isRecord(list)) {
        return false;
      }
      const items = Array.isArray(list.items) ? list.items.filter(isRecord) : [];
      return (
        (Array.isArray(list.testHistory) && list.testHistory.length > 0) ||
        items.some((item) => typeof item.attempts === "number" && item.attempts > 0) ||
        // Only a list made in the app stores its words.
        (list.id !== DEMO_LIST_ID && items.some((item) => Boolean(item.word)))
      );
    })
  );
};

/**
 * Are these cards, or later states of them, in the stored lists? The proof the
 * sync wants before it stops asking the account for them.
 */
export const holdsCards = (
  storage: KeyValueStorage,
  lists: readonly { listId: string; cards: readonly { id: string; updatedAt: string }[] }[]
): boolean => {
  const stored = parse(read(storage, LISTS_KEY));
  if (!Array.isArray(stored)) {
    return false;
  }
  const byId = new Map(stored.filter(isRecord).map((list) => [list.id, list.items]));
  return lists.every(({ listId, cards }) => {
    const items = byId.get(listId);
    const dates = new Map(
      (Array.isArray(items) ? items : [])
        .filter(isRecord)
        .map((item) => [item.id, Date.parse(String(item.updatedAt))])
    );
    return cards.every(
      (card) => (dates.get(card.id) ?? Number.NaN) >= Date.parse(card.updatedAt)
    );
  });
};

type Snapshot = Record<string, string>;

/** Throws if the storage cannot be read: an unread key must not look absent. */
const snapshot = (storage: KeyValueStorage): Snapshot => {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null && isPersonalKey(key)) {
      keys.push(key);
    }
  }
  const values: Snapshot = {};
  for (const key of keys.sort()) {
    const value = storage.getItem(key);
    if (value !== null) {
      values[key] = value;
    }
  }
  return values;
};

const readSnapshot = (raw: string | null): Snapshot | null => {
  const value = parse(raw);
  return isRecord(value)
    ? (Object.fromEntries(
        Object.entries(value).filter(
          ([key, entry]) => typeof entry === "string" && isPersonalKey(key)
        )
      ) as Snapshot)
    : null;
};

const eraseLive = (storage: KeyValueStorage) => {
  for (const key of Object.keys(snapshot(storage))) {
    storage.removeItem(key);
  }
};

const restore = (storage: KeyValueStorage, values: Snapshot): boolean =>
  Object.entries(values).every(([key, value]) => writeChecked(storage, key, value));

const slotFor = (storage: KeyValueStorage, owner: string | null): string => {
  if (owner !== null) {
    // What is live is newer than any older copy of the same account.
    return `${PARKED_PREFIX}${owner}`;
  }
  // Nobody's progress has no owner to come back for it: never overwrite one.
  let slot = `${PARKED_PREFIX}local`;
  for (let index = 2; storage.getItem(slot) !== null; index += 1) {
    slot = `${PARKED_PREFIX}local.${index}`;
  }
  return slot;
};

export type SwitchResult =
  /** `reload`: the live data changed, what the page holds in memory is stale. */
  | { ok: true; reload: boolean }
  /** The device refused the copy. Nothing changed: the previous owner stays. */
  | { ok: false };

/**
 * Hands the device over to `to`: sets the live personal keys aside, then
 * brings back those `to` had left here. The caller reloads the page.
 */
export const switchOwner = (storage: KeyValueStorage, to: string): SwitchResult => {
  let from: string | null;
  let live: Snapshot;
  let slot: string | null = null;
  try {
    from = readOwner(storage);
    if (from === to) {
      return { ok: true, reload: false };
    }
    live = snapshot(storage);
    if (Object.keys(live).length > 0 && (from !== null || hasLocalProgress(storage))) {
      slot = slotFor(storage, from);
    }
  } catch {
    return { ok: false };
  }

  const undo = (): SwitchResult => {
    try {
      eraseLive(storage);
      if (!restore(storage, live)) {
        // Keep the journal and the copy: `recoverSwitch` finishes the change
        // at the next opening, so the copy is still found by its owner.
        return { ok: false };
      }
      if (from === null) {
        storage.removeItem(OWNER_KEY);
      } else if (!writeChecked(storage, OWNER_KEY, from)) {
        return { ok: false };
      }
      storage.removeItem(SWITCH_KEY);
      if (slot) {
        storage.removeItem(slot);
      }
    } catch {
      // Same as above.
    }
    return { ok: false };
  };

  try {
    // 1. The copy. Nothing is erased or changed until it has been read back.
    if (slot && !writeChecked(storage, slot, JSON.stringify(live))) {
      remove(storage, slot);
      return { ok: false };
    }
    // 2. The journal, then the owner: from here the other tabs see a foreign
    // owner and stop writing (lib/account/owner-guard.ts).
    if (
      !writeChecked(storage, SWITCH_KEY, JSON.stringify({ to })) ||
      !writeChecked(storage, OWNER_KEY, to)
    ) {
      return undo();
    }
    // 3. Another tab may have written between 1 and 2.
    const latest = snapshot(storage);
    if (slot && JSON.stringify(latest) !== JSON.stringify(live)) {
      live = latest;
      if (!writeChecked(storage, slot, JSON.stringify(live))) {
        return undo();
      }
    }
    // 4. Out with the old, in with what the newcomer had left here.
    const parked = readSnapshot(storage.getItem(`${PARKED_PREFIX}${to}`)) ?? {};
    eraseLive(storage);
    if (!restore(storage, parked)) {
      return undo();
    }
    // The journal goes first: with it and without the copy, a recovery would
    // erase what has just been restored.
    storage.removeItem(SWITCH_KEY);
    storage.removeItem(`${PARKED_PREFIX}${to}`);
    return {
      ok: true,
      reload: Object.keys(live).length > 0 || Object.keys(parked).length > 0
    };
  } catch {
    return undo();
  }
};

/**
 * Finishes a change of owner cut short (the tab was killed in the middle).
 * True when the live data changed. To call before the lists are loaded, or
 * reload the page when it returns true.
 */
export const recoverSwitch = (storage: KeyValueStorage): boolean => {
  const raw = read(storage, SWITCH_KEY);
  if (raw === null) {
    return false;
  }
  try {
    const journal = parse(raw);
    const to = isRecord(journal) && typeof journal.to === "string" ? journal.to : null;
    if (!to || readOwner(storage) !== to) {
      // Cut before the owner changed: nothing was erased yet.
      storage.removeItem(SWITCH_KEY);
      return false;
    }
    const parked = readSnapshot(storage.getItem(`${PARKED_PREFIX}${to}`)) ?? {};
    eraseLive(storage);
    if (!restore(storage, parked)) {
      return true;
    }
    storage.removeItem(SWITCH_KEY);
    storage.removeItem(`${PARKED_PREFIX}${to}`);
    return true;
  } catch {
    return false;
  }
};

/**
 * The account is gone (deleted here or elsewhere): the progress stays on the
 * phone, as nobody's, without anything that was meant for that account.
 */
export const releaseOwner = (storage: KeyValueStorage, uid: string) => {
  remove(storage, `${PARKED_PREFIX}${uid}`);
  remove(storage, SESSION_KEY);
  if (readOwner(storage) === uid) {
    for (const key of [DIRTY_KEY, PULL_KEY, DAYS_KEY, PLAN_BASE_KEY, PERSON_KEY, OWNER_KEY]) {
      remove(storage, key);
    }
  }
};

/** Lists to send → date (ms) of their newest change when they were marked. */
export type DirtyLists = Record<string, number>;

export interface PullState {
  /** Server time (ms) up to which this device has read, null before the first time. */
  at: number | null;
  /**
   * Lists the account holds and this build could not take entirely (a list or
   * cards it does not know yet): asked again once it does.
   */
  held: string[];
}

export interface SyncState {
  dirty(): DirtyLists;
  markDirty(lists: DirtyLists): void;
  /** `upTo`: newest change that was sent. A later mark stays. */
  clearDirty(listId: string, upTo: number): void;
  pull(): PullState;
  savePull(state: PullState): void;
  days(): StoredDays;
  saveDays(days: StoredDays): void;
  /** The exam plan as last agreed with the account, null before the first time. */
  planBase(): string | null;
  savePlanBase(plan: string): void;
}

const parseDirty = (raw: string | null): DirtyLists => {
  const value = parse(raw);
  return isRecord(value)
    ? (Object.fromEntries(
        Object.entries(value).filter(
          ([, at]) => typeof at === "number" && Number.isFinite(at)
        )
      ) as DirtyLists)
    : {};
};

const parsePull = (raw: string | null): PullState => {
  const value = parse(raw);
  return isRecord(value)
    ? {
        at: typeof value.at === "number" && Number.isFinite(value.at) ? value.at : null,
        held: Array.isArray(value.held)
          ? value.held.filter((id): id is string => typeof id === "string")
          : []
      }
    : { at: null, held: [] };
};

/**
 * What the account has still to send or to read, re-read from storage each
 * time (two tabs share it). When the storage refuses a write (full), that value
 * lives in memory for the visit; signing in again marks every list anyway.
 */
export const createSyncState = (storage: KeyValueStorage): SyncState => {
  const memory = new Map<string, string>();
  const load = (key: string) => memory.get(key) ?? read(storage, key);
  const save = (key: string, value: string) => {
    if (writeChecked(storage, key, value)) {
      memory.delete(key);
    } else {
      memory.set(key, value);
    }
  };

  return {
    dirty: () => parseDirty(load(DIRTY_KEY)),
    markDirty(lists) {
      const next = parseDirty(load(DIRTY_KEY));
      for (const [listId, at] of Object.entries(lists)) {
        next[listId] = Math.max(at, next[listId] ?? 0);
      }
      save(DIRTY_KEY, JSON.stringify(next));
    },
    clearDirty(listId, upTo) {
      const next = parseDirty(load(DIRTY_KEY));
      if (next[listId] !== undefined && next[listId] <= upTo) {
        delete next[listId];
        save(DIRTY_KEY, JSON.stringify(next));
      }
    },
    pull: () => parsePull(load(PULL_KEY)),
    savePull: (state) => save(PULL_KEY, JSON.stringify(state)),
    days: () => parseDays(load(DAYS_KEY)),
    saveDays: (days) => save(DAYS_KEY, JSON.stringify(trimDays(days))),
    planBase: () => load(PLAN_BASE_KEY),
    savePlanBase: (plan) => save(PLAN_BASE_KEY, plan)
  };
};
