"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";
import type { ReminderClient } from "@/lib/reminders-client";
import { track } from "@/lib/track";
import { HourField, InstallSteps } from "./parts";
import styles from "./reminders.module.css";
import { browserPermission, useReminder, type ReminderAccount } from "./useReminder";

type Outcome = "on" | "stopped" | "stopFailed" | "failed" | "denied" | "dismissed";

/**
 * « Rappel quotidien », in the account panel: turn it on, change its hour, stop
 * it. Where the browser cannot, it says why, or how to on an iPhone.
 */
export function ReminderSetting({
  account,
  client
}: {
  account: ReminderAccount;
  /** Tests only. */
  client?: ReminderClient;
}) {
  const t = useMessages().reminders;
  const titleId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const { state, support, enable, stop } = useReminder(account, client);
  /** The hour picked and not saved yet. */
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const { status } = account.state;

  if (status === "off" || support === null) {
    return null;
  }

  const hour = picked ?? state.hour;
  const run = async (action: () => Promise<Outcome>) => {
    // The pressed button is about to be disabled or to leave: the focus would
    // fall out of the dialog, and Escape would no longer close it.
    sectionRef.current?.focus({ preventScroll: true });
    setBusy(true);
    setOutcome(null);
    setOutcome(await action());
    setBusy(false);
  };
  const save = () =>
    run(async () => {
      const wasOn = state.on;
      const result = await enable(hour);
      if (result === "on") {
        setPicked(null);
        if (!wasOn) {
          track({ name: "push_accepted", hour });
        }
      }
      return result;
    });

  const blocked = support === "ready" && browserPermission() === "denied";
  const usable = support === "ready" && (status === "signed-in" || status === "starting");
  const hint =
    support === "old-ios"
      ? t.oldIos
      : support === "unsupported"
        ? t.unsupported
        : !usable
          ? t.setting.signedOut
          : blocked
            ? t.denied
            : state.on
              ? t.on(state.hour)
              : t.setting.off;
  // What the hint already says is not said twice.
  const said: Record<Outcome, string | null> = {
    on: null,
    stopped: t.setting.stopped,
    stopFailed: t.setting.stopFailed,
    failed: t.failed,
    denied: blocked ? null : t.denied,
    dismissed: t.dismissed
  };

  return (
    <section ref={sectionRef} tabIndex={-1} className={styles.setting} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.settingTitle}>
        {t.setting.title}
      </h3>

      {support === "install" ? (
        <InstallSteps />
      ) : (
        <>
          <p role="status">{hint}</p>
          {usable && !blocked ? (
            <HourField
              hour={hour}
              disabled={busy}
              onChange={(next) => {
                setPicked(next);
                setOutcome(null);
              }}
            />
          ) : null}
          <p className={styles.outcome} role="status">
            {busy ? t.working : outcome && said[outcome]}
          </p>
          {usable && (state.on || !blocked) ? (
            <div className={styles.actions}>
              {state.on && hour === state.hour ? null : blocked ? null : (
                <Button disabled={busy} onClick={() => void save()}>
                  {state.on ? t.save : t.activate}
                </Button>
              )}
              {state.on ? (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => ((await stop()) ? "stopped" : "stopFailed"))
                  }
                >
                  {t.setting.stop}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
