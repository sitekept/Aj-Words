// Sending this device's progress to the account and reading back the rest.
// Pure: the database, the progress and the device's own state are injected, so
// two devices, a cut in the middle or a deleted account are tested against a
// database in memory (sync.test.ts).
//
// Nothing here can count twice or lose an answer:
//   - a list goes through a transaction: read, merge, write. Sent again, it
//     merges into itself and nothing is written;
//   - a day is an absolute total, rewritten as it is;
//   - a list leaves the `dirty` queue only once the account has confirmed it,
//     and only up to the change that was sent;
//   - the profile must exist for anything else to be written (firestore.rules),
//     and only an explicit sign-in creates it: a device left behind by a
//     deleted account cannot bring the data back.

import {
  decodeCards,
  encodeCards,
  newestChange,
  type ProgressCard
} from "./card-codec.ts";
import { confirmDay, unsentDays } from "./day-counter.ts";
import type { SyncState } from "./device-data.ts";
import { dbErrorKind } from "./errors.ts";
import {
  MAX_CARDS_LENGTH,
  type DayDoc,
  type DeviceDoc,
  type ProfileDoc,
  type ReportDoc
} from "./model.ts";

/** Lists written within this delay of the last reading are read once more. */
const PULL_OVERLAP_MS = 10_000;

/** Same shape as `ListProgressCards` of lib/progress-merge.ts. */
export interface ListCards {
  listId: string;
  cards: ProgressCard[];
}

/**
 * The learner's progress, as the account needs it. Injected: the store owns it.
 * Bundled lists only — a list created in the app stays on its device.
 */
export interface AccountProgress {
  /**
   * The cards of a bundled list that have progress (a reset card has: its date
   * is what erases the other device's), retired cards included; [] otherwise.
   */
  read(listId: string): ProgressCard[];
  /** Does this build know this list, or this card of it? */
  accepts(listId: string, cardId?: string): boolean;
  /**
   * Both states joined card by card, the most recent whole. Must give the same
   * data whatever the order of its arguments, and keep the cards of either.
   */
  merge(a: readonly ProgressCard[], b: readonly ProgressCard[]): ProgressCard[];
  /**
   * Merges these cards into the lists. Resolves to true once they are SAVED on
   * the device: what has been read is not asked for again.
   */
  apply(overlays: ListCards[]): Promise<boolean>;
}

export interface ProgressRow {
  listId: string;
  cards: unknown;
  /** Server time, ms. */
  updatedAt: number;
}

export const SUBCOLLECTIONS = ["progress", "days", "devices", "reports"] as const;
export type Subcollection = (typeof SUBCOLLECTIONS)[number];

/** What the account needs from a database (Firestore: lib/account/firestore-db.ts). */
export interface AccountDb {
  readProfile(uid: string): Promise<ProfileDoc | null>;
  /** Creates the profile, or refreshes an existing one. Explicit sign-in only. */
  openProfile(uid: string, profile: ProfileDoc): Promise<void>;
  /** Must fail, and not create it, when the profile is gone. */
  updateProfile(uid: string, patch: Partial<ProfileDoc>): Promise<void>;
  /** The lists written after `since` (server ms), or all of them. */
  readProgress(uid: string, since: number | null): Promise<ProgressRow[]>;
  /**
   * In one transaction: `update` gets the stored string (null: no document)
   * and returns the one to write, or null to write nothing. May be called again.
   */
  updateProgress(
    uid: string,
    listId: string,
    update: (stored: unknown) => string | null
  ): Promise<void>;
  writeDay(uid: string, dayId: string, day: DayDoc): Promise<void>;
  writeDevice(uid: string, deviceId: string, device: DeviceDoc): Promise<void>;
  deleteDevice(uid: string, deviceId: string): Promise<void>;
  writeReport(uid: string, reportId: string, report: ReportDoc): Promise<void>;
  /** Deletes every document of one subcollection. */
  clear(uid: string, name: Subcollection): Promise<void>;
  deleteProfile(uid: string): Promise<void>;
}

export type SyncResult =
  /** `refused`: something was not accepted and stays in the queue. */
  | { status: "done"; refused: boolean }
  /** Offline or busy: the queue is intact, to be tried again. */
  | { status: "retry" }
  /** The account can no longer be used from this device. */
  | { status: "closed"; reason: "deleted" | "session" }
  /** The device changed hands, or the student signed out. */
  | { status: "stopped" };

export type ProfileFields = Partial<
  Pick<ProfileDoc, "locale" | "known" | "missed" | "plan">
>;

export interface AccountSyncOptions {
  uid: string;
  deviceId: string;
  db: AccountDb;
  state: SyncState;
  progress: AccountProgress;
  /** What the profile should say now. `plan` left out: the plan is not synced. */
  profile(): ProfileFields;
  /**
   * The account holds another plan than this device, and it is the newer one.
   * `profile()` must give it back from then on, or the old one would be sent.
   */
  onPlan(plan: string): void;
  /** True: nothing more may be sent or merged (asked after every wait). */
  stopped(): boolean;
  now(): Date;
}

export interface AccountSync {
  /**
   * Sends what waits; with `pull`, first reads what changed elsewhere. One run
   * at a time: a call during a run starts another one after it.
   */
  run(options?: { pull?: boolean }): Promise<SyncResult>;
}

/**
 * Which plan is right, knowing the last one both sides agreed on (`base`): the
 * side that moved since. Both did: this device, where the student is now.
 */
export const resolvePlan = (
  base: string | null,
  local: string,
  remote: string
): "local" | "remote" =>
  local === remote || (base === null ? local !== "" : local !== base) ? "local" : "remote";

class Stopped extends Error {}

interface Queued {
  pull: boolean;
  result: Promise<SyncResult>;
}

export const createAccountSync = (options: AccountSyncOptions): AccountSync => {
  const { uid, deviceId, db, state, progress } = options;
  /** The string the account holds, for the lists read or written this visit. */
  const known = new Map<string, string>();
  /** The profile as last sent or read, to send only what changed. */
  let sentProfile: string | null = null;

  const checkpoint = () => {
    if (options.stopped()) {
      throw new Stopped();
    }
  };

  const hold = (listId: string, held: boolean) => {
    const pull = state.pull();
    if (pull.held.includes(listId) !== held) {
      state.savePull({
        ...pull,
        held: held ? [...pull.held, listId] : pull.held.filter((id) => id !== listId)
      });
    }
  };

  /** What `merged` brings to this device, and whether it can take all of it. */
  const incoming = (listId: string, merged: ProgressCard[]) => {
    const accepted = merged.filter((card) => progress.accepts(listId, card.id));
    const here = encodeCards(listId, progress.read(listId));
    return {
      cards: encodeCards(listId, accepted) === here ? [] : accepted,
      complete: accepted.length === merged.length
    };
  };

  const openProfile = async () => {
    const profile = await db.readProfile(uid);
    checkpoint();
    if (!profile) {
      throw Object.assign(new Error("profile gone"), { code: "not-found" });
    }
    const local = options.profile().plan;
    if (local !== undefined && resolvePlan(state.planBase(), local, profile.plan) === "remote") {
      state.savePlanBase(profile.plan);
      options.onPlan(profile.plan);
    }
    const current = options.profile();
    await db.updateProfile(uid, { ...current, lastSeenAt: options.now().toISOString() });
    checkpoint();
    rememberProfile(current);
  };

  const signature = ({ locale, known: right, missed, plan }: ProfileFields) =>
    JSON.stringify([locale, right, missed, plan]);

  const rememberProfile = (sent: ProfileFields) => {
    sentProfile = signature(sent);
    if (sent.plan !== undefined) {
      state.savePlanBase(sent.plan);
    }
  };

  const sendProfile = async () => {
    const current = options.profile();
    if (signature(current) === sentProfile) {
      return;
    }
    await db.updateProfile(uid, { ...current, lastSeenAt: options.now().toISOString() });
    checkpoint();
    rememberProfile(current);
  };

  const pull = async () => {
    const { at, held } = state.pull();
    // Lists or cards an older build could not take: the transaction reads them
    // again, now that this build may know them.
    for (const listId of held) {
      if (progress.accepts(listId)) {
        state.markDirty({ [listId]: 0 });
      }
    }
    const rows = await db.readProgress(uid, at === null ? null : at - PULL_OVERLAP_MS);
    checkpoint();

    const overlays: ListCards[] = [];
    const incomplete: string[] = [];
    let newest = at ?? 0;
    for (const row of rows) {
      newest = Math.max(newest, row.updatedAt);
      const remote = decodeCards(row.listId, row.cards);
      if (!remote || !progress.accepts(row.listId)) {
        incomplete.push(row.listId);
        continue;
      }
      const here = progress.read(row.listId);
      const merged = progress.merge(here, remote);
      const { cards, complete } = incoming(row.listId, merged);
      if (cards.length) {
        overlays.push({ listId: row.listId, cards });
      }
      if (!complete) {
        incomplete.push(row.listId);
      }
      known.set(row.listId, row.cards as string);
      if (encodeCards(row.listId, merged) !== row.cards) {
        state.markDirty({ [row.listId]: newestChange(here) });
      }
    }

    if (overlays.length && !(await progress.apply(overlays))) {
      // Not saved here: ask for the same lists again next time.
      return;
    }
    checkpoint();
    state.savePull({
      at: newest || null,
      held: [...new Set([...state.pull().held, ...incomplete])]
    });
  };

  /** False when the account's document cannot be merged with this build. */
  const sendList = async (listId: string): Promise<boolean> => {
    const before = progress.read(listId);
    const beforeText = encodeCards(listId, before);
    const isHeld = state.pull().held.includes(listId);
    if (!isHeld && (before.length === 0 || known.get(listId) === beforeText)) {
      state.clearDirty(listId, newestChange(before));
      return true;
    }

    let merged: ProgressCard[] = [];
    let text = "";
    let readable = true;
    await db.updateProgress(uid, listId, (stored) => {
      checkpoint();
      const remote = stored === null ? [] : decodeCards(listId, stored);
      readable = remote !== null;
      if (!remote) {
        return null;
      }
      merged = progress.merge(before, remote);
      text = encodeCards(listId, merged);
      readable = text.length <= MAX_CARDS_LENGTH;
      return !readable || text === (stored ?? "") ? null : text;
    });
    checkpoint();
    if (!readable) {
      hold(listId, true);
      return false;
    }

    known.set(listId, text);
    const { cards, complete } = incoming(listId, merged);
    // Answered while it was being sent: the queue keeps the list.
    const moved = encodeCards(listId, progress.read(listId)) !== beforeText;
    if (cards.length && !(await progress.apply([{ listId, cards }]))) {
      return true;
    }
    checkpoint();
    hold(listId, !complete);
    if (!moved) {
      state.clearDirty(listId, newestChange(merged));
    }
    return true;
  };

  const sendDay = async (day: DayDoc) => {
    await db.writeDay(uid, `${day.date}_${deviceId}`, day);
    checkpoint();
    state.saveDays(confirmDay(state.days(), day, options.now()));
  };

  /**
   * One step; true when it was refused. A refusal is either one document's
   * problem, and the others go on, or the sign that the account is gone.
   */
  const refused = async (step: () => Promise<unknown>): Promise<boolean> => {
    try {
      return (await step()) === false;
    } catch (error) {
      if (error instanceof Stopped || dbErrorKind(error) !== "refused") {
        throw error;
      }
      if (!(await db.readProfile(uid))) {
        throw Object.assign(new Error("profile gone"), { code: "profile-gone" });
      }
      checkpoint();
      return true;
    }
  };

  const runOnce = async (withPull: boolean): Promise<SyncResult> => {
    let anyRefused = false;
    const step = async (action: () => Promise<unknown>) => {
      checkpoint();
      anyRefused = (await refused(action)) || anyRefused;
    };
    try {
      if (withPull || sentProfile === null) {
        await step(openProfile);
      }
      if (withPull) {
        await step(pull);
      }
      for (const listId of Object.keys(state.dirty()).sort()) {
        await step(() => sendList(listId));
      }
      for (const day of unsentDays(state.days())) {
        await step(() => sendDay(day));
      }
      if (sentProfile !== null) {
        await step(sendProfile);
      }
      return { status: "done", refused: anyRefused };
    } catch (error) {
      if (error instanceof Stopped || options.stopped()) {
        return { status: "stopped" };
      }
      if ((error as { code?: string }).code === "profile-gone") {
        return { status: "closed", reason: "deleted" };
      }
      return dbErrorKind(error) === "session"
        ? { status: "closed", reason: "session" }
        : { status: "retry" };
    }
  };

  let running: Promise<SyncResult> | null = null;
  let next: Queued | null = null;

  const start = (withPull: boolean): Promise<SyncResult> => {
    const result = runOnce(withPull).finally(() => {
      running = null;
    });
    running = result;
    return result;
  };

  return {
    run({ pull: withPull = false } = {}) {
      if (next) {
        next.pull ||= withPull;
        return next.result;
      }
      if (!running) {
        return start(withPull);
      }
      const queued: Queued = {
        pull: withPull,
        result: running.then(() => {
          next = null;
          return start(queued.pull);
        })
      };
      next = queued;
      return queued.result;
    }
  };
};

/**
 * Everything this account stored. The subcollections go first: cut in the
 * middle, the profile is still there and the deletion can be resumed. Once it
 * is gone the rules refuse every write, and the second pass removes what
 * another device may have sent in between.
 */
export const eraseAccountData = async (db: AccountDb, uid: string): Promise<void> => {
  for (const name of SUBCOLLECTIONS) {
    await db.clear(uid, name);
  }
  await db.deleteProfile(uid);
  for (const name of SUBCOLLECTIONS) {
    await db.clear(uid, name);
  }
};
