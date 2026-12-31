"use client";

// The account in the app: puts together the store, Firebase and the browser
// around lib/account/controller.ts, which holds the logic.
//
// With NEXT_ENABLED off, the hook is inert: no listener, no storage key read
// or written, nothing of Firebase loaded, `state.status` is « off ».

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { builtinCatalogue, isBuiltinListId } from "@/lib/builtin-vocabulary";
import { NEXT_ENABLED } from "@/lib/features";
import type { KeyValueStorage } from "@/lib/local-backup";
import { LOCALE_STORAGE_KEY, writeLocale, type Locale } from "@/lib/locale";
import { mergeCards, type ListProgressCards } from "@/lib/progress-merge";
import { newestChange, progressCounts } from "@/lib/account/card-codec";
import { loadAccountClient } from "@/lib/account/client";
import {
  ACCOUNT_OFF,
  createAccountController,
  type AccountController,
  type AccountState
} from "@/lib/account/controller";
import { unsentDays, type CountedAnswer, type DayEvent } from "@/lib/account/day-counter";
import { createSyncState, holdsCards } from "@/lib/account/device-data";
import type { DeviceDoc, ReportDoc } from "@/lib/account/model";
import { createOwnerGuard } from "@/lib/account/owner-guard";
import type { WordList } from "@/types/vocabulary";

/** What `useVocabularyStore` returns, as far as the account needs it. */
export interface AccountStore {
  hydrated: boolean;
  /** The lists as the student sees them: only for « known » and « missed ». */
  lists: readonly WordList[];
  /** Bundled lists with progress, from `state.lists` (retired cards included). */
  progress: readonly ListProgressCards[];
  mergeProgress(overlays: readonly ListProgressCards[]): void;
  acceptOwner(): void;
}

export interface UseAccountOptions {
  store: AccountStore;
  locale: Locale | null;
  /** The exam plan as stored on this device, "" without one; undefined while unknown. */
  plan?: string;
  /** A newer plan came from the account ("" = removed): store it and show it. */
  onPlan?(plan: string): void;
}

export type AnswerInput = Omit<CountedAnswer, "bundled">;

export interface Account {
  state: AccountState;
  /** To call when the sign-in button appears, so that its press opens the window at once. */
  prepareSignIn(): void;
  /** From the press itself. The result is in `state`. */
  signIn(): Promise<void>;
  /** Answers « Ajouter la progression de ce téléphone à ton compte ? » (status « asking »). */
  answerLocalProgress(add: boolean): Promise<void>;
  signOut(): Promise<void>;
  /** After a confirmation, from the press itself. Also finishes a deletion cut short. */
  deleteAccount(): Promise<void>;
  /** Does something recorded here still wait to be sent? Read from the storage. */
  hasUnsent(): boolean;
  /** Sends what waits now instead of after a quiet minute. */
  sendNow(): void;
  /** Hides the error or the notice. */
  dismiss(): void;
  /**
   * One recorded answer (quiz: with `onAttemptFinalized`; flashcards: with each
   * assessment). A course exam question: both ids null.
   */
  recordAnswer(answer: AnswerInput): void;
  /** Takes back the same answer (« Annuler » on a flashcard). */
  undoAnswer(answer: AnswerInput): void;
  /** An exercise finished; its percent, or null without a score. */
  recordSession(score: number | null): void;
  /** Time spent since the last call, pauses left out by the caller. */
  recordTime(seconds: number): void;
  /** A live explanation asked to the coach. */
  recordCoach(): void;
  /** The reminder of this device, null to remove it. False: not saved. */
  saveDevice(device: Omit<DeviceDoc, "updatedAt"> | null): Promise<boolean>;
  /** « Signaler » under an explanation. False: not saved. */
  saveReport(report: Omit<ReportDoc, "updatedAt">): Promise<boolean>;
}

/** How long merged cards may take to be on the device before they are asked for again. */
const SAVE_WAIT_MS = 5_000;

/** Storage blocked: the account works for the visit, and nothing is kept. */
const memoryStorage = (): KeyValueStorage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key)
  };
};

const deviceStorage = (): KeyValueStorage => {
  try {
    void window.localStorage.length;
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
};

const newId = (): string => {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
  }
};

const nothing = () => () => undefined;
const offState = () => ACCOUNT_OFF;

export const useAccount = ({ store, locale, plan, onPlan }: UseAccountOptions): Account => {
  const [controller, setController] = useState<AccountController | null>(null);
  // What the controller reads at the moment it needs it, long after a render.
  const latest = useRef({ store, locale, onPlan });
  /** Asked again each time the lists change; see `apply` below. */
  const savedChecks = useRef(new Set<() => void>());
  const seenProgress = useRef<readonly ListProgressCards[] | null>(null);

  // Before every other effect of this hook, which read it.
  useEffect(() => {
    latest.current = { store, locale, onPlan };
  });

  const ready = NEXT_ENABLED && store.hydrated && locale !== null;

  useEffect(() => {
    if (!ready) {
      return;
    }
    const storage = deviceStorage();
    const checks = savedChecks.current;
    const cardsOf = (listId: string) =>
      latest.current.store.progress.find((list) => list.listId === listId)?.cards ?? [];

    const created = createAccountController({
      storage,
      guard: createOwnerGuard(storage, () => latest.current.store.acceptOwner()),
      loadClient: loadAccountClient,
      progress: {
        read: cardsOf,
        accepts: (listId, cardId) => {
          const list = builtinCatalogue.get(listId, latest.current.locale ?? "fr");
          return Boolean(
            list && (cardId === undefined || list.items.some((item) => item.id === cardId))
          );
        },
        merge: (a, b) => mergeCards(a, b),
        // The store merges on its next render and saves in its own effect,
        // which runs before this hook's: once the cards are in storage, the
        // account need not be asked for them again.
        apply: (overlays) =>
          new Promise((resolve) => {
            const done = (saved: boolean) => {
              checks.delete(check);
              window.clearTimeout(timer);
              resolve(saved);
            };
            const check = () => {
              if (holdsCards(storage, overlays)) {
                done(true);
              }
            };
            const timer = window.setTimeout(() => done(false), SAVE_WAIT_MS);
            checks.add(check);
            latest.current.store.mergeProgress(overlays);
            check();
          })
      },
      listsWithProgress: () =>
        Object.fromEntries(
          latest.current.store.progress.map(({ listId, cards }) => [listId, newestChange(cards)])
        ),
      profile: () => ({
        locale: latest.current.locale ?? "fr",
        ...progressCounts(latest.current.store.lists.flatMap((list) => list.items))
      }),
      onPlan: (remote) => latest.current.onPlan?.(remote),
      reload: () => {
        // The personal keys may just have been set aside, and a French tester's
        // language is only inferred from them: keep it, or the page would ask.
        const { locale: current } = latest.current;
        if (current && storage.getItem(LOCALE_STORAGE_KEY) === null) {
          writeLocale(current);
        }
        window.location.reload();
      },
      now: () => new Date(),
      schedule: (run, delay) => {
        const timer = window.setTimeout(run, delay);
        return () => window.clearTimeout(timer);
      },
      newId
    });

    const onVisibility = () =>
      created.pageChanged(document.visibilityState === "hidden" ? "hidden" : "visible");
    const onHide = () => created.pageChanged("hidden");
    const onOnline = () => created.pageChanged("online");
    const onStorage = () => created.storageChanged();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", onStorage);

    seenProgress.current = latest.current.store.progress;
    setController(created);
    created.start();

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", onStorage);
      created.stop();
      setController(null);
    };
  }, [ready]);

  // The lists that changed since the last render go to the queue.
  useEffect(() => {
    const before = seenProgress.current;
    if (!controller || !before || before === store.progress) {
      return;
    }
    seenProgress.current = store.progress;
    const known = new Map(before.map((list) => [list.listId, list]));
    controller.listsChanged(
      Object.fromEntries(
        store.progress
          .filter((list) => known.get(list.listId) !== list)
          .map(({ listId, cards }) => [listId, newestChange(cards)])
      )
    );
    [...savedChecks.current].forEach((check) => check());
  }, [controller, store.progress]);

  useEffect(() => {
    if (controller && plan !== undefined) {
      controller.setPlan(plan);
    }
  }, [controller, plan]);

  const state = useSyncExternalStore(
    controller?.subscribe ?? nothing,
    controller?.getState ?? offState,
    offState
  );

  const record = useCallback((event: DayEvent) => controller?.record(event), [controller]);

  const actions = useMemo<Omit<Account, "state">>(() => {
    const counted = (answer: AnswerInput): CountedAnswer => ({
      ...answer,
      bundled: answer.listId !== null && isBuiltinListId(answer.listId)
    });
    const later = async () => undefined;
    return {
      prepareSignIn: () => controller?.prepare(),
      signIn: () => controller?.signIn(latest.current.locale ?? "fr") ?? later(),
      answerLocalProgress: (add) => controller?.answerLocalProgress(add) ?? later(),
      signOut: () => controller?.signOut() ?? later(),
      deleteAccount: () => controller?.deleteAccount() ?? later(),
      hasUnsent: () => {
        if (!controller) {
          return false;
        }
        const waiting = createSyncState(deviceStorage());
        return Object.keys(waiting.dirty()).length > 0 || unsentDays(waiting.days()).length > 0;
      },
      // Leaving the page sends what waits, and does nothing else.
      sendNow: () => controller?.pageChanged("hidden"),
      dismiss: () => controller?.dismiss(),
      recordAnswer: (answer) => record({ type: "answer", ...counted(answer) }),
      undoAnswer: (answer) => record({ type: "undo", ...counted(answer) }),
      recordSession: (score) => record({ type: "session", score }),
      recordTime: (seconds) => record({ type: "time", seconds }),
      recordCoach: () => record({ type: "coach" }),
      saveDevice: async (device) => (await controller?.saveDevice(device)) ?? false,
      saveReport: async (report) => (await controller?.saveReport(report)) ?? false
    };
  }, [controller, record]);

  return useMemo(() => ({ state, ...actions }), [state, actions]);
};
