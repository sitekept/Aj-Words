// The account as a whole: who is signed in, whose progress is on the device,
// when to send. No React and no Firebase: the client, the storage, the timers
// and the page reload are injected (lib/account/useAccount.ts provides the real
// ones, controller.test.ts the fake ones).

import type { KeyValueStorage } from "../local-backup.ts";
import type { AccountClient, AccountUser } from "./client.ts";
import { recordDayEvent, unsentDays, type DayEvent } from "./day-counter.ts";
import {
  changedSinceSignOut,
  claimOwner,
  createSyncState,
  endSession,
  hasLocalProgress,
  hasParked,
  readDeletion,
  readDeviceId,
  readOwner,
  readPerson,
  readSession,
  recoverSwitch,
  releaseOwner,
  resumeSession,
  switchOwner,
  writeDeletion,
  writePerson,
  writeSession,
  type DirtyLists
} from "./device-data.ts";
import { dbErrorKind, needsRecentSignIn, signInErrorKind, type SignInErrorKind } from "./errors.ts";
import { MAX_PLAN_LENGTH, type DeviceDoc, type ReportDoc } from "./model.ts";
import type { OwnerGuard } from "./owner-guard.ts";
import {
  createAccountSync,
  eraseAccountData,
  type AccountProgress,
  type AccountSync
} from "./sync.ts";

export type AccountStatus =
  /** The feature is off in this build: show nothing. */
  | "off"
  | "signed-out"
  /** Signed in on this device; Firebase is loading, or offline. Answers count. */
  | "starting"
  | "signing-in"
  /**
   * Waiting for `answerLocalProgress`: « Ajouter la progression de ce téléphone ? »
   * Also when the phone has an owner, if somebody studied on it since the
   * sign-out: only what was done since is at stake then.
   */
  | "asking"
  | "signed-in"
  | "deleting"
  /** A deletion was cut short: `deleteAccount` finishes it. */
  | "deletion-pending";

export type AccountNotice =
  /** The sign-in is no longer valid; the progress stays on the phone. */
  | "session-ended"
  /** The account was deleted from another device. */
  | "account-deleted"
  /** « Supprimer mes données » is done. */
  | "data-deleted";

export interface AccountState {
  status: AccountStatus;
  /**
   * The signed-in account, offline too (« starting »); null otherwise. For what
   * is kept per account on this device (lib/coach/store.ts); never sent anywhere.
   */
  uid: string | null;
  user: { firstName: string; photoUrl: string | null } | null;
  error: SignInErrorKind | null;
  notice: AccountNotice | null;
  sync: "idle" | "syncing" | "offline" | "refused";
}

export const ACCOUNT_OFF: AccountState = {
  status: "off",
  uid: null,
  user: null,
  error: null,
  notice: null,
  sync: "idle"
};

export interface AccountControllerOptions {
  storage: KeyValueStorage;
  guard: OwnerGuard;
  loadClient(): Promise<AccountClient>;
  progress: AccountProgress;
  /** Every bundled list with progress → date (ms) of its newest change. */
  listsWithProgress(): DirtyLists;
  profile(): { locale: "fr" | "he"; known: number; missed: number };
  /** The account holds a newer exam plan ("" = none). */
  onPlan(plan: string): void;
  /** What the page holds in memory is no longer this device's data. */
  reload(): void;
  now(): Date;
  /** setTimeout; returns what cancels it. */
  schedule(run: () => void, delay: number): () => void;
  newId(): string;
}

export interface AccountController {
  getState(): AccountState;
  subscribe(listener: () => void): () => void;
  start(): void;
  stop(): void;
  /** Loads Firebase. Call it when the sign-in button appears: see `signIn`. */
  prepare(): void;
  signIn(locale: "fr" | "he"): Promise<void>;
  answerLocalProgress(add: boolean): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
  /** Forgets the error and the notice, once read. */
  dismiss(): void;
  record(event: DayEvent): void;
  listsChanged(lists: DirtyLists): void;
  setPlan(plan: string): void;
  pageChanged(change: "hidden" | "visible" | "online"): void;
  /** Another tab wrote to the storage. */
  storageChanged(): void;
  /** This device's reminder; null deletes it. False when it could not be saved. */
  saveDevice(device: Omit<DeviceDoc, "updatedAt"> | null): Promise<boolean>;
  saveReport(report: Omit<ReportDoc, "updatedAt">): Promise<boolean>;
}

/** Without any new answer for this long, what waits is sent. */
export const QUIET_MS = 60_000;
/** After an exercise: the time for its last answer to reach the lists. */
export const AFTER_SESSION_MS = 1_500;
/** Back on the app this long after the last look: see what other devices sent. */
export const PULL_AGAIN_MS = 60_000;
const FIRST_RETRY_MS = 30_000;
const LAST_RETRY_MS = 15 * 60_000;
/** Signing out does not wait longer than this for the last sending. */
const SIGN_OUT_WAIT_MS = 4_000;

interface Connection {
  uid: string;
  client: AccountClient;
  sync: AccountSync;
}

export const createAccountController = (
  options: AccountControllerOptions
): AccountController => {
  const { storage, guard } = options;
  const syncState = createSyncState(storage);
  const listeners = new Set<() => void>();

  let state: AccountState = { ...ACCOUNT_OFF, status: "signed-out" };
  let running = false;
  let connection: Connection | null = null;
  let asking: { client: AccountClient; user: AccountUser } | null = null;
  let unsubscribe: (() => void) | null = null;
  let cancelTimer: (() => void) | null = null;
  /** The timer set is the short one of a finished exercise: nothing postpones it. */
  let soon = false;
  let retryDelay = FIRST_RETRY_MS;
  let needsPull = true;
  let pulledAt = 0;
  let plan: string | undefined;

  const set = (patch: Partial<AccountState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const wait = (run: () => void, delay: number) => {
    cancelTimer?.();
    soon = delay === AFTER_SESSION_MS;
    cancelTimer = options.schedule(() => {
      cancelTimer = null;
      run();
    }, delay);
  };

  const disconnect = () => {
    connection = null;
    cancelTimer?.();
    cancelTimer = null;
  };

  const signedOut = (patch: Partial<AccountState> = {}) => {
    disconnect();
    asking = null;
    set({ status: "signed-out", uid: null, user: null, error: null, notice: null, sync: "idle", ...patch });
  };

  const sessionEnded = () => {
    endSession(storage, options.now().getTime());
    signedOut({ notice: "session-ended" });
  };

  /** Another tab gave the device to someone else: only a reload is right. */
  const changedHands = (): boolean => {
    if (!guard.changed()) {
      return false;
    }
    disconnect();
    options.reload();
    return true;
  };

  const quietly = (work: Promise<unknown>) => work.catch(() => undefined);

  // --- Sending -------------------------------------------------------------

  const run = async (pull = false): Promise<void> => {
    const current = connection;
    if (!current || changedHands()) {
      return;
    }
    needsPull ||= pull;
    const withPull = needsPull;
    cancelTimer?.();
    cancelTimer = null;
    set({ sync: "syncing" });
    const result = await current.sync.run({ pull: withPull });
    if (connection !== current) {
      return;
    }

    if (result.status === "done") {
      retryDelay = FIRST_RETRY_MS;
      if (withPull) {
        needsPull = false;
        pulledAt = options.now().getTime();
      }
      set({ sync: result.refused ? "refused" : "idle" });
      if (!result.refused && !cancelTimer && hasWork()) {
        // Answered during the sending.
        wait(() => void run(), QUIET_MS);
      }
    } else if (result.status === "retry") {
      set({ sync: "offline" });
      wait(() => void run(), retryDelay);
      retryDelay = Math.min(LAST_RETRY_MS, retryDelay * 2);
    } else if (result.status === "closed") {
      if (result.reason === "deleted") {
        // The progress stays on the phone, as nobody's.
        releaseOwner(storage, current.uid);
        guard.accept();
        signedOut({ notice: "account-deleted" });
      } else {
        sessionEnded();
      }
      await quietly(current.client.signOut());
    } else {
      changedHands();
    }
  };

  const hasWork = () =>
    Object.keys(syncState.dirty()).length > 0 || unsentDays(syncState.days()).length > 0;

  const connect = (client: AccountClient, user: AccountUser) => {
    const current: Connection = {
      uid: user.uid,
      client,
      sync: createAccountSync({
        uid: user.uid,
        deviceId: readDeviceId(storage, options.newId),
        db: client.db,
        state: syncState,
        progress: options.progress,
        profile: () => ({
          ...options.profile(),
          ...(plan !== undefined && plan.length <= MAX_PLAN_LENGTH ? { plan } : {})
        }),
        onPlan: (remote) => {
          plan = remote;
          options.onPlan(remote);
        },
        stopped: () => connection !== current || guard.changed(),
        now: options.now
      })
    };
    connection = current;
    resumeSession(storage, user.uid);
    needsPull = true;
    retryDelay = FIRST_RETRY_MS;
    listen(client);
    set({
      status: "signed-in",
      uid: user.uid,
      user: { firstName: user.firstName, photoUrl: user.photoUrl },
      error: null
    });
    void run(true);
  };

  /** After an explicit sign-in: everything is compared again, both ways. */
  const connectAfresh = (client: AccountClient, user: AccountUser) => {
    writeSession(storage, user.uid);
    writePerson(storage, user.person);
    guard.accept();
    syncState.savePull({ ...syncState.pull(), at: null });
    syncState.markDirty(options.listsWithProgress());
    connect(client, user);
  };

  // --- Opening the app already signed in -------------------------------------

  const listen = (client: AccountClient) => {
    unsubscribe ??= client.onUser((user) => {
      if (!running || guard.changed()) {
        return;
      }
      if (state.status === "deletion-pending") {
        const pending = readDeletion(storage);
        if (pending && (pending.erased || user?.uid === pending.uid)) {
          void finishDeletion(client, pending.uid);
        } else {
          sessionEnded();
        }
        return;
      }
      if (state.status !== "starting" && state.status !== "signed-in") {
        // In the middle of an explicit step, which knows its user itself.
        return;
      }
      const session = readSession(storage);
      if (user && user.uid === session) {
        if (!connection) {
          connect(client, user);
        }
      } else if (user || session === null) {
        // Another tab signed out, or is signing someone else in.
        signedOut();
      } else {
        sessionEnded();
      }
    });
  };

  const open = async () => {
    try {
      const client = await options.loadClient();
      if (running) {
        listen(client);
      }
    } catch {
      if (running) {
        set({ sync: "offline" });
        wait(() => void open(), retryDelay);
        retryDelay = Math.min(LAST_RETRY_MS, retryDelay * 2);
      }
    }
  };

  // --- Whose progress ---------------------------------------------------------

  const refuseSignIn = async (client: AccountClient | null, error: SignInErrorKind) => {
    signedOut({ error });
    if (client) {
      await quietly(client.signOut());
    }
  };

  /** Gives the device to `user`, what was studied here added or set aside. */
  const takeOver = async (client: AccountClient, user: AccountUser, add = false) => {
    const result = switchOwner(storage, user.uid, { add });
    if (!result.ok) {
      await refuseSignIn(client, "storage");
      return;
    }
    if (!result.reload) {
      connectAfresh(client, user);
      return;
    }
    writeSession(storage, user.uid);
    writePerson(storage, user.person);
    disconnect();
    options.reload();
  };

  // --- Deleting ----------------------------------------------------------------

  const finishDeletion = async (client: AccountClient, uid: string, interactive = false) => {
    set({ status: "deleting", error: null, notice: null });
    try {
      if (!readDeletion(storage)?.erased) {
        await eraseAccountData(client.db, uid);
        writeDeletion(storage, { uid, erased: true });
      }
      try {
        await client.deleteUser();
      } catch (error) {
        if (!interactive || !needsRecentSignIn(error)) {
          throw error;
        }
        await client.confirmIdentity(true);
        await client.deleteUser();
      }
    } catch (error) {
      // Gone already: the answer to the previous attempt was lost.
      const gone = readDeletion(storage)?.erased && dbErrorKind(error) === "session";
      if (!gone) {
        set({
          status: "deletion-pending",
          error: needsRecentSignIn(error) ? null : signInErrorKind(error)
        });
        return;
      }
    }
    writeDeletion(storage, null);
    releaseOwner(storage, uid);
    guard.accept();
    signedOut({ notice: "data-deleted" });
    await quietly(client.signOut());
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    start() {
      if (running) {
        return;
      }
      running = true;
      if (recoverSwitch(storage)) {
        options.reload();
        return;
      }
      const session = readSession(storage);
      if (!session || session !== readOwner(storage)) {
        return;
      }
      set(
        readDeletion(storage)?.uid === session
          ? { status: "deletion-pending" }
          : { status: "starting", uid: session }
      );
      void open();
    },

    stop() {
      running = false;
      disconnect();
      unsubscribe?.();
      unsubscribe = null;
    },

    prepare() {
      void quietly(options.loadClient());
    },

    async signIn(locale) {
      if (state.status !== "signed-out" || changedHands()) {
        return;
      }
      set({ status: "signing-in", error: null, notice: null });
      let client: AccountClient | null = null;
      let user: AccountUser;
      try {
        client = await options.loadClient();
        user = await client.signIn(locale);
        const at = options.now().toISOString();
        // The only place that creates a profile: see lib/account/sync.ts.
        await client.db.openProfile(user.uid, {
          firstName: user.firstName,
          locale,
          createdAt: at,
          lastSeenAt: at,
          known: 0,
          missed: 0,
          plan: ""
        });
      } catch (error) {
        await refuseSignIn(client, signInErrorKind(error));
        return;
      }
      if (changedHands()) {
        return;
      }
      writeDeletion(storage, null);

      const owner = readOwner(storage);
      if (owner && owner !== user.uid && user.person && readPerson(storage) === user.person) {
        // The same person, whose account was deleted from another device: the
        // progress of this phone is still theirs to keep or not.
        releaseOwner(storage, owner);
        guard.accept();
      }
      // Answers given since the owner signed out may be anybody's, whoever
      // signs in now: never the owner's without a word.
      if (readOwner(storage) === null ? hasLocalProgress(storage) : changedSinceSignOut(storage)) {
        asking = { client, user };
        set({
          status: "asking",
          user: { firstName: user.firstName, photoUrl: user.photoUrl }
        });
      } else if (
        readOwner(storage) === user.uid ||
        // Nothing studied yet: the exam chosen here stays, without a reload.
        (readOwner(storage) === null &&
          !hasParked(storage, user.uid) &&
          claimOwner(storage, user.uid))
      ) {
        connectAfresh(client, user);
      } else {
        await takeOver(client, user);
      }
    },

    async answerLocalProgress(add) {
      const question = asking;
      if (!question || changedHands()) {
        return;
      }
      asking = null;
      const { uid } = question.user;
      if (!add || readOwner(storage) !== null || hasParked(storage, uid)) {
        await takeOver(question.client, question.user, add);
      } else if (claimOwner(storage, uid)) {
        connectAfresh(question.client, question.user);
      } else {
        await refuseSignIn(question.client, "storage");
      }
    },

    async signOut() {
      const current = connection;
      const client = current?.client ?? asking?.client;
      if (current && !changedHands()) {
        let cancel: () => void = () => undefined;
        await Promise.race([
          current.sync
            .run()
            .then(() =>
              // No reminder on a phone where nobody is signed in.
              quietly(
                current.client.db.deleteDevice(
                  current.uid,
                  readDeviceId(storage, options.newId)
                )
              )
            ),
          new Promise<void>((resolve) => {
            cancel = options.schedule(resolve, SIGN_OUT_WAIT_MS);
          })
        ]);
        cancel();
      }
      endSession(storage, options.now().getTime());
      signedOut();
      if (client) {
        await quietly(client.signOut());
      }
    },

    async deleteAccount() {
      const before = state.status;
      const uid = readSession(storage);
      if ((before !== "signed-in" && before !== "deletion-pending") || !uid || changedHands()) {
        return;
      }
      set({ status: "deleting", error: null, notice: null });
      let client: AccountClient;
      try {
        client = connection?.client ?? (await options.loadClient());
        await client.confirmIdentity();
      } catch (error) {
        if (dbErrorKind(error) !== "session") {
          set({ status: before, error: signInErrorKind(error) });
          return;
        }
        if (!readDeletion(storage)?.erased) {
          // Nobody is signed in any more: nothing can be deleted without it.
          sessionEnded();
          return;
        }
        client = await options.loadClient();
      }
      disconnect();
      if (!readDeletion(storage)) {
        writeDeletion(storage, { uid, erased: false });
      }
      await finishDeletion(client, uid, true);
    },

    dismiss() {
      if (state.error || state.notice) {
        set({ error: null, notice: null });
      }
    },

    record(event) {
      const session = readSession(storage);
      const counting = state.status === "starting" || state.status === "signed-in";
      if (!counting || guard.changed() || !session || session !== readOwner(storage)) {
        return;
      }
      syncState.saveDays(recordDayEvent(syncState.days(), event, options.now()));
      if (event.type === "session") {
        soon = false;
      }
      if (connection && state.sync !== "offline" && !(cancelTimer && soon)) {
        wait(() => void run(), event.type === "session" ? AFTER_SESSION_MS : QUIET_MS);
      }
    },

    listsChanged(lists) {
      // Signed out too: the owner's next sign-in finds what changed meanwhile.
      if (guard.changed() || readOwner(storage) === null || !Object.keys(lists).length) {
        return;
      }
      syncState.markDirty(lists);
      if (connection && !cancelTimer) {
        wait(() => void run(), QUIET_MS);
      }
    },

    setPlan(next) {
      if (next === plan) {
        return;
      }
      plan = next;
      if (connection && !cancelTimer) {
        wait(() => void run(), QUIET_MS);
      }
    },

    pageChanged(change) {
      if (!running) {
        return;
      }
      if (change === "hidden") {
        if (connection && hasWork()) {
          void run();
        }
        return;
      }
      if (changedHands()) {
        return;
      }
      if (state.status === "starting" && !unsubscribe) {
        void open();
      } else if (connection) {
        const old = options.now().getTime() - pulledAt > PULL_AGAIN_MS;
        if (old || state.sync === "offline") {
          void run(old);
        }
      }
    },

    storageChanged() {
      if (running) {
        changedHands();
      }
    },

    async saveDevice(device) {
      const current = connection;
      if (!current) {
        return false;
      }
      const id = readDeviceId(storage, options.newId);
      try {
        await (device
          ? current.client.db.writeDevice(current.uid, id, {
              ...device,
              updatedAt: options.now().toISOString()
            })
          : current.client.db.deleteDevice(current.uid, id));
        return true;
      } catch {
        return false;
      }
    },

    async saveReport(report) {
      const current = connection;
      if (!current) {
        return false;
      }
      try {
        await current.client.db.writeReport(current.uid, options.newId(), {
          ...report,
          updatedAt: options.now().toISOString()
        });
        return true;
      } catch {
        return false;
      }
    }
  };
};
