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

import { clearCoachStorage } from "../coach/store.ts";
import { DEMO_LIST_ID } from "../demo-list.ts";
import { BACKUP_PREFIX, listBackupKeys, type KeyValueStorage } from "../local-backup.ts";
import {
  changesBetween,
  DIRTY_KEY,
  hasLaterDates,
  isChanged,
  isRecord,
  LISTS_KEY,
  mergeSnapshots,
  MOCK_RESULTS_KEY,
  parse,
  PLAN_KEY,
  type Snapshot
} from "./after-sign-out.ts";
import { parseDays, trimDays, type StoredDays } from "./day-counter.ts";

export { DIRTY_KEY };
export const OWNER_KEY = "mila.account.owner";
/** The uid signed in here; absent once signed out (the owner stays). */
export const SESSION_KEY = "mila.account.session";
/** Google's id of the owner: the same person after their account was deleted elsewhere. */
export const PERSON_KEY = "mila.account.person";
/** A deletion under way, `{ uid, erased }`: resumed if it is cut short. */
export const DELETION_KEY = "mila.account.deletion";
export const DEVICE_KEY = "mila.account.device";
export const PULL_KEY = "mila.account.pull";
export const DAYS_KEY = "mila.account.days";
export const PLAN_BASE_KEY = "mila.account.planBase";
/**
 * When the owner signed out (ms), while nobody has signed in since. Their
 * progress as it was then is in `<PARKED_PREFIX><owner>`.
 */
export const LEFT_KEY = "mila.account.left";
/** `<prefix><uid>`, or `<prefix>local`, `<prefix>local.2`… for nobody's progress. */
export const PARKED_PREFIX = "mila.account.parked.";
/** Present only while a change of owner is under way. */
export const SWITCH_KEY = "mila.account.switch";
/** Beside it, while the live keys are still those of before: to be erased. */
const ERASE_KEY = "mila.account.erase";
/** Rewritten when the live data was replaced and the owner stayed the same. */
const TURN_KEY = "mila.account.turn";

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

/**
 * The rotating backups are copies of the lists: set aside with them, they would
 * take their room four times over. They are erased with the live data, or the
 * next account's lists could be restored from them.
 */
const isCopiedKey = (key: string): boolean =>
  isPersonalKey(key) && !key.startsWith(BACKUP_PREFIX);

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

/**
 * Is there anything here worth asking about before an account takes it? An
 * answer given, a finished series, a mock exam result, an exam plan, a list of
 * the student's own. Unreadable lists count: better one question too many.
 */
export const hasLocalProgress = (storage: KeyValueStorage): boolean => {
  const lists = parse(read(storage, LISTS_KEY));
  if (lists === undefined) {
    return true;
  }
  const results = parse(read(storage, MOCK_RESULTS_KEY));
  if (read(storage, PLAN_KEY) || (isRecord(results) && Object.keys(results).length > 0)) {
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

/** Throws if the storage cannot be read: an unread key must not look absent. */
const snapshot = (storage: KeyValueStorage): Snapshot => {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null && isCopiedKey(key)) {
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
          ([key, entry]) => typeof entry === "string" && isCopiedKey(key)
        )
      ) as Snapshot)
    : null;
};

const eraseLive = (storage: KeyValueStorage) => {
  for (const key of [...Object.keys(snapshot(storage)), ...listBackupKeys(storage)]) {
    storage.removeItem(key);
  }
};

const restore = (storage: KeyValueStorage, values: Snapshot): boolean =>
  Object.entries(values).every(([key, value]) => writeChecked(storage, key, value));

const slotOf = (uid: string) => `${PARKED_PREFIX}${uid}`;

/** Nobody's progress has no owner to come back for it: never overwrite one. */
const freeLocalSlot = (storage: KeyValueStorage): string => {
  let slot = `${PARKED_PREFIX}local`;
  for (let index = 2; storage.getItem(slot) !== null; index += 1) {
    slot = `${PARKED_PREFIX}local.${index}`;
  }
  return slot;
};

// --- Signing out ------------------------------------------------------------

/**
 * Signs out. The progress stays visible, as the owner's; a copy of it is kept,
 * so that what anybody studies next can be told apart from it. Without room for
 * the copy, only the date is known, and `switchOwner` refuses to guess.
 */
export const endSession = (storage: KeyValueStorage, now: number) => {
  const owner = readOwner(storage);
  if (owner !== null && readSession(storage) === owner) {
    writeChecked(storage, LEFT_KEY, String(now));
    try {
      // While a change of owner waits to be finished, that slot is its source.
      if (storage.getItem(SWITCH_KEY) === null) {
        const copy = JSON.stringify(snapshot(storage));
        if (!writeChecked(storage, slotOf(owner), copy)) {
          remove(storage, slotOf(owner));
        }
      }
    } catch {
      // No copy: see above.
    }
  }
  writeSession(storage, null);
};

/** The owner is signed in again: what `endSession` kept is out of date. */
export const resumeSession = (storage: KeyValueStorage, uid: string) => {
  remove(storage, LEFT_KEY);
  if (read(storage, SWITCH_KEY) === null) {
    remove(storage, slotOf(uid));
  }
};

/** Did somebody study on this phone since its owner signed out? */
export const changedSinceSignOut = (storage: KeyValueStorage): boolean => {
  const owner = readOwner(storage);
  const left = Number(read(storage, LEFT_KEY));
  if (owner === null || !left) {
    return false;
  }
  try {
    const base = readSnapshot(storage.getItem(slotOf(owner)));
    return base
      ? isChanged(base, snapshot(storage))
      : hasLaterDates(snapshot(storage), left);
  } catch {
    return true;
  }
};

/** Has this account progress set aside on this phone? */
export const hasParked = (storage: KeyValueStorage, uid: string): boolean =>
  read(storage, slotOf(uid)) !== null;

// --- Changing the owner -------------------------------------------------------

export type SwitchResult =
  /** `reload`: the live data changed, what the page holds in memory is stale. */
  | { ok: true; reload: boolean }
  /** The device refused the copy. Nothing changed: the previous owner stays. */
  | { ok: false };

/**
 * Brings back what `to` had left here, joined with what is live. False when the
 * storage refuses: live is as it was, the journal and the copy stay.
 */
const bringBack = (storage: KeyValueStorage, to: string): boolean => {
  const live = snapshot(storage);
  const parked = readSnapshot(storage.getItem(slotOf(to))) ?? {};
  const wanted = mergeSnapshots(parked, live);
  if (!restore(storage, wanted)) {
    for (const key of Object.keys(wanted)) {
      if (live[key] === undefined) {
        remove(storage, key);
      }
    }
    restore(storage, live);
    return false;
  }
  // The journal goes first: with it and without the copy, the recovery would
  // not find what it is told to bring back.
  storage.removeItem(LEFT_KEY);
  storage.removeItem(SWITCH_KEY);
  storage.removeItem(slotOf(to));
  return true;
};

/**
 * Gives the device to `to`, and brings back what `to` had left here. The caller
 * reloads the page. The live progress goes:
 *   - nobody's: with `add`, to `to`; otherwise aside, as nobody's;
 *   - another account's, untouched since: aside, for that account;
 *   - studied on since its owner signed out: the owner keeps the copy made
 *     then. The later part goes to `to` with `add`; otherwise everything is
 *     also set aside as nobody's, and no account gets it.
 * `to` may be the owner in that last case (« these answers are not mine »).
 */
export const switchOwner = (
  storage: KeyValueStorage,
  to: string,
  { add = false }: { add?: boolean } = {}
): SwitchResult => {
  let from: string | null;
  let later: boolean;
  let live: Snapshot;
  let base: Snapshot | null = null;
  let mine: Snapshot;
  let localSlot: string;
  const backups: Snapshot = {};
  /** What the slots held before, to put back. */
  const slots = new Map<string, string | null>();
  try {
    from = readOwner(storage);
    later = changedSinceSignOut(storage);
    if (from === to && (add || !later)) {
      return { ok: true, reload: false };
    }
    if (storage.getItem(SWITCH_KEY) !== null) {
      // The previous change is not finished: its copy must not be overwritten.
      return { ok: false };
    }
    if (from !== null && later) {
      base = readSnapshot(storage.getItem(slotOf(from)));
      if (!base) {
        return { ok: false };
      }
    }
    live = snapshot(storage);
    mine = readSnapshot(storage.getItem(slotOf(to))) ?? {};
    localSlot = freeLocalSlot(storage);
    for (const key of listBackupKeys(storage)) {
      backups[key] = storage.getItem(key) ?? "";
    }
  } catch {
    return { ok: false };
  }

  /** Where everything goes, before anything live is erased. */
  const copies = (): [string, Snapshot][] => {
    if (Object.keys(live).length === 0) {
      return [];
    }
    if (from !== null && !later) {
      return [[slotOf(from), live]];
    }
    if (add) {
      const changes = changesBetween(base ?? {}, live);
      const added = base ? changes : { ...live, [DIRTY_KEY]: changes[DIRTY_KEY] ?? "{}" };
      return [[slotOf(to), mergeSnapshots(mine, added)]];
    }
    return from !== null || hasLocalProgress(storage) ? [[localSlot, live]] : [];
  };
  const writeCopies = (): boolean =>
    copies().every(([slot, value]) => {
      if (!slots.has(slot)) {
        slots.set(slot, storage.getItem(slot));
      }
      return writeChecked(storage, slot, JSON.stringify(value));
    });
  const putSlotsBack = () => {
    for (const [slot, before] of slots) {
      if (before === null) {
        storage.removeItem(slot);
      } else if (storage.getItem(slot) !== before) {
        writeChecked(storage, slot, before);
      }
    }
  };

  let erased = false;
  const undo = (): SwitchResult => {
    try {
      if (erased) {
        eraseLive(storage);
        // Until the end, what is live must not be taken for `to`'s: cut or
        // refused here, `recoverSwitch` finishes the change at the next opening.
        writeChecked(storage, ERASE_KEY, "1");
        if (!restore(storage, live)) {
          return { ok: false };
        }
      }
      if (from === null) {
        storage.removeItem(OWNER_KEY);
      } else if (readOwner(storage) !== from && !writeChecked(storage, OWNER_KEY, from)) {
        return { ok: false };
      }
      storage.removeItem(SWITCH_KEY);
      storage.removeItem(ERASE_KEY);
      putSlotsBack();
      if (erased) {
        restore(storage, backups);
      }
    } catch {
      // Same as above.
    }
    return { ok: false };
  };

  try {
    // 1. The copies. Nothing is erased until they have been read back.
    if (!writeCopies()) {
      putSlotsBack();
      return { ok: false };
    }
    // 2. The journal, then the owner: from here the other tabs see a foreign
    // owner and stop writing (lib/account/owner-guard.ts).
    if (
      !writeChecked(storage, ERASE_KEY, "1") ||
      !writeChecked(storage, SWITCH_KEY, JSON.stringify({ to })) ||
      !writeChecked(storage, OWNER_KEY, to)
    ) {
      return undo();
    }
    if (from === to && !writeChecked(storage, TURN_KEY, `${Number(read(storage, TURN_KEY)) + 1}`)) {
      return undo();
    }
    // 3. Another tab may have written between 1 and 2.
    const latest = snapshot(storage);
    if (JSON.stringify(latest) !== JSON.stringify(live)) {
      live = latest;
      if (!writeCopies()) {
        return undo();
      }
    }
    // 4. Out with the old, in with what `to` had left here.
    erased = true;
    eraseLive(storage);
    storage.removeItem(ERASE_KEY);
    if (!bringBack(storage, to)) {
      return undo();
    }
    return {
      ok: true,
      reload: Object.keys(live).length > 0 || Object.keys(mine).length > 0
    };
  } catch {
    return undo();
  }
};

/**
 * Finishes a change of owner cut short (the tab was killed in the middle).
 * True when the live data changed. To call before the lists are loaded, or
 * reload the page when it returns true.
 *
 * It cannot reload the page for ever: each `true` has removed a key of the
 * journal for good, and a removal needs no room. When the copy does not fit,
 * the page opens without it, and the next openings try again; what is studied
 * meanwhile is joined with it.
 */
export const recoverSwitch = (storage: KeyValueStorage): boolean => {
  let changed = false;
  try {
    const raw = storage.getItem(SWITCH_KEY);
    if (raw === null) {
      storage.removeItem(ERASE_KEY);
      return false;
    }
    const journal = parse(raw);
    const to = isRecord(journal) && typeof journal.to === "string" ? journal.to : null;
    if (!to || readOwner(storage) !== to) {
      // Cut before the owner changed: nothing was erased yet.
      storage.removeItem(SWITCH_KEY);
      storage.removeItem(ERASE_KEY);
      return false;
    }
    if (storage.getItem(ERASE_KEY) !== null) {
      eraseLive(storage);
      storage.removeItem(ERASE_KEY);
      if (storage.getItem(ERASE_KEY) !== null) {
        return false;
      }
      changed = true;
    }
    return (bringBack(storage, to) && storage.getItem(SWITCH_KEY) === null) || changed;
  } catch {
    return changed;
  }
};

/** Changes whenever the live data is replaced: what a tab compares. */
export const readTurn = (storage: KeyValueStorage): string =>
  `${readOwner(storage) ?? ""} ${read(storage, TURN_KEY) ?? ""}`;

/**
 * The account is gone (deleted here or elsewhere): the progress stays on the
 * phone, as nobody's, without anything that was meant for that account.
 */
export const releaseOwner = (storage: KeyValueStorage, uid: string) => {
  remove(storage, slotOf(uid));
  remove(storage, SESSION_KEY);
  if (readOwner(storage) === uid) {
    for (const key of [LEFT_KEY, DIRTY_KEY, PULL_KEY, DAYS_KEY, PLAN_BASE_KEY, PERSON_KEY, OWNER_KEY]) {
      remove(storage, key);
    }
    // The agreement given to the coach carries the account's id.
    clearCoachStorage(storage);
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
