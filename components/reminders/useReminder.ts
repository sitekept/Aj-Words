"use client";

// The reminder of this device in React: lib/reminders.ts with the real browser,
// the account's `saveDevice` and Firebase, loaded only after a « Oui ».

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Account } from "@/lib/account/useAccount";
import { useLocale } from "@/lib/i18n/context";
import {
  REMINDER_STORAGE_KEY,
  enableReminder,
  parseReminder,
  reminderSupport,
  stopReminder,
  timeZoneOf,
  type ReminderDeps,
  type ReminderResult,
  type ReminderState,
  type ReminderSupport
} from "@/lib/reminders";
import type { ReminderClient } from "@/lib/reminders-client";

/** What the reminder needs of `useAccount`: pass the whole object. */
export type ReminderAccount = Pick<Account, "state" | "saveDevice">;

const listeners = new Set<() => void>();
/** Storage refused: the choice holds for the visit. */
let unsaved: string | null = null;

const readRaw = (): string | null => {
  try {
    return unsaved ?? window.localStorage.getItem(REMINDER_STORAGE_KEY);
  } catch {
    return unsaved;
  }
};

export const readReminder = (): ReminderState => parseReminder(readRaw());

export const writeReminder = (state: ReminderState): void => {
  const raw = JSON.stringify(state);
  try {
    window.localStorage.setItem(REMINDER_STORAGE_KEY, raw);
    unsaved = null;
  } catch {
    unsaved = raw;
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

const browserSupport = (): ReminderSupport =>
  reminderSupport({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    installed:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true,
    hasPush: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
  });

export const browserPermission = (): NotificationPermission =>
  "Notification" in window ? Notification.permission : "denied";

const loadedOnDemand: ReminderClient = {
  register: async () => (await import("@/lib/reminders-client")).reminderClient.register(),
  unregister: async () => (await import("@/lib/reminders-client")).reminderClient.unregister()
};

export const reminderDeps = (
  save: ReminderAccount["saveDevice"],
  client: ReminderClient = loadedOnDemand
): ReminderDeps => ({
  // Not after an `await`: the browser wants the press itself.
  askPermission: () => Notification.requestPermission(),
  register: client.register,
  unregister: client.unregister,
  save,
  timeZone: () =>
    timeZoneOf(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      new Date().getTimezoneOffset()
    ),
  now: () => Date.now()
});

export interface Reminder {
  state: ReminderState;
  /** Null until the browser is known (first render). */
  support: ReminderSupport | null;
  /** From the press itself: the browser's question comes first. */
  enable(hour: number): Promise<ReminderResult["status"]>;
  /** False when the account could not be told: the reminder is still on. */
  stop(): Promise<boolean>;
}

export const useReminder = (account: ReminderAccount, client?: ReminderClient): Reminder => {
  const locale = useLocale();
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const state = useMemo(() => parseReminder(raw), [raw]);
  const [support, setSupport] = useState<ReminderSupport | null>(null);

  useEffect(() => setSupport(browserSupport()), []);

  const { saveDevice } = account;
  return useMemo(
    () => ({
      state,
      support,
      enable: async (hour) => {
        const result = await enableReminder(
          reminderDeps(saveDevice, client),
          readReminder(),
          hour,
          locale
        );
        if (result.status === "on") {
          writeReminder(result.state);
        }
        return result.status;
      },
      stop: async () => {
        const next = await stopReminder(reminderDeps(saveDevice, client), readReminder());
        if (next) {
          writeReminder(next);
        }
        return next !== null;
      }
    }),
    [state, support, saveDevice, client, locale]
  );
};
