"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "@/lib/i18n/context";
import { forgetSaved, refreshReminder } from "@/lib/reminders";
import {
  browserPermission,
  readReminder,
  reminderDeps,
  writeReminder,
  type ReminderAccount
} from "./useReminder";

/**
 * Shows nothing: keeps the account's copy of this device's reminder right when
 * the app opens (another time zone or language, an address that changed, a
 * sign-in after a sign-out). Firebase's messaging part is loaded only when a
 * reminder is on and something has to be sent.
 */
export function ReminderKeeper({ account }: { account: ReminderAccount }) {
  const locale = useLocale();
  const { saveDevice } = account;
  const { status, notice } = account.state;
  const working = useRef(false);

  useEffect(() => {
    if (status === "signed-out") {
      // Signing out deleted the account's copy: the next sign-in puts it back.
      // An account deleted takes the reminder with it for good.
      const state = readReminder();
      const deleted = notice === "data-deleted" || notice === "account-deleted";
      if (state.saved || (deleted && state.on)) {
        writeReminder({ ...forgetSaved(state), on: state.on && !deleted });
      }
      return;
    }
    if (status !== "signed-in" || working.current) {
      return;
    }
    working.current = true;
    const before = readReminder();
    void refreshReminder(reminderDeps(saveDevice), before, browserPermission(), locale)
      .then((next) => {
        // Changed by the student meanwhile: theirs is the newer one.
        if (next && JSON.stringify(readReminder()) === JSON.stringify(before)) {
          writeReminder(next);
        }
      })
      .finally(() => {
        working.current = false;
      });
  }, [status, notice, saveDevice, locale]);

  return null;
}
