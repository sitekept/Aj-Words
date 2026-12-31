"use client";

import { useEffect, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui";
import { localDay } from "@/lib/exam-plan";
import { useMessages } from "@/lib/i18n/context";
import { markOffered, shouldOffer, snooze } from "@/lib/reminders";
import type { ReminderClient } from "@/lib/reminders-client";
import { track } from "@/lib/track";
import { HourField, InstallSteps } from "./parts";
import styles from "./reminders.module.css";
import {
  browserPermission,
  readReminder,
  useReminder,
  writeReminder,
  type ReminderAccount
} from "./useReminder";

type Step =
  | "ask"
  | "install"
  /** « Oui » without an account, then back from the sign-in. */
  | "account"
  /** One sentence, nothing left to press. */
  | "on"
  | "declined"
  | "dismissed"
  | "denied";

/**
 * « Un rappel par jour ? », under the result of a session that was just
 * finished — never when the app opens, never on a result reopened from the
 * history: whoever mounts it decides that. Renders nothing when there is
 * nothing to offer (already on, refused lately, a browser that cannot).
 */
export function ReminderOffer({
  account,
  onOpenAccount,
  client
}: {
  account: ReminderAccount;
  /** Opens the account panel, which signs in. */
  onOpenAccount: () => void;
  /** Tests only. */
  client?: ReminderClient;
}) {
  const messages = useMessages();
  const t = messages.reminders;
  const { support, enable } = useReminder(account, client);
  const [step, setStep] = useState<Step | null>(null);
  const [hour, setHour] = useState(() => readReminder().hour);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const decided = useRef(false);
  const cardRef = useRef<HTMLElement>(null);
  const shownStep = useRef<Step | null>(null);

  // Once: showing it counts, and what it stores must not hide it.
  useEffect(() => {
    if (support === null || decided.current) {
      return;
    }
    decided.current = true;
    const state = readReminder();
    const now = Date.now();
    const today = localDay(now);
    if (shouldOffer(state, { support, permission: browserPermission(), now, today })) {
      writeReminder(markOffered(state, now, today));
      setStep("ask");
    }
  }, [support]);

  // The pressed button leaves with its step: the focus goes to what replaces it.
  useEffect(() => {
    if (shownStep.current && step !== shownStep.current) {
      cardRef.current?.focus({ preventScroll: true });
    }
    shownStep.current = step;
  }, [step]);

  if (step === null || account.state.status === "off") {
    return null;
  }

  const { status } = account.state;
  const signedIn = status === "signed-in" || status === "starting";

  /** Whatever the answer, the question does not come back for a long time. */
  const settle = (next: Step) => {
    writeReminder(snooze(readReminder(), Date.now()));
    setStep(next);
  };

  const activate = async () => {
    setBusy(true);
    setFailed(false);
    const result = await enable(hour);
    setBusy(false);
    if (result === "failed") {
      setFailed(true);
      return;
    }
    if (result === "on") {
      track({ name: "push_accepted", hour });
    }
    settle(result);
  };

  const accept = () => {
    if (support === "install") {
      settle("install");
    } else if (signedIn) {
      void activate();
    } else {
      setStep("account");
      onOpenAccount();
    }
  };

  const notNow = (
    <Button variant="outline" disabled={busy} onClick={() => settle("declined")}>
      {t.offer.notNow}
    </Button>
  );
  const error = (
    <p className={styles.error} role="alert">
      {failed ? t.failed : null}
    </p>
  );

  if (step === "on" || step === "declined" || step === "dismissed" || step === "denied") {
    return (
      <section ref={cardRef} tabIndex={-1} className={styles.card} role="status">
        <p>
          {step === "on" ? t.on(hour) : step === "declined" ? t.offer.declined : t[step]}
        </p>
      </section>
    );
  }

  const title =
    step === "ask" || (step === "account" && signedIn) ? t.offer.title : t[step].title;

  return (
    <section ref={cardRef} tabIndex={-1} className={styles.card} aria-label={title}>
      <h2 className={styles.title}>
        <BellRing size={22} aria-hidden="true" />
        {title}
      </h2>

      {step === "ask" ? (
        <>
          <p>{t.offer.body}</p>
          <HourField hour={hour} disabled={busy} onChange={setHour} />
          {signedIn || support === "install" ? null : (
            <p className={styles.note}>{t.offer.needsAccount}</p>
          )}
          {error}
          <div className={styles.actions}>
            {/* Not the main action of the screen, which is the end screen's « Terminer ». */}
            <Button variant="secondary" disabled={busy} onClick={accept}>
              {busy ? t.working : t.offer.yes}
            </Button>
            {notNow}
          </div>
        </>
      ) : step === "account" ? (
        <>
          <p>{signedIn ? t.account.ready : t.account.body}</p>
          {error}
          <div className={styles.actions}>
            {signedIn ? (
              <Button variant="secondary" disabled={busy} onClick={() => void activate()}>
                {busy ? t.working : t.activate}
              </Button>
            ) : (
              <Button variant="secondary" onClick={onOpenAccount}>{messages.account.signIn}</Button>
            )}
            {notNow}
          </div>
        </>
      ) : (
        <>
          <InstallSteps />
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setStep(null)}>{t.install.done}</Button>
          </div>
        </>
      )}
    </section>
  );
}
