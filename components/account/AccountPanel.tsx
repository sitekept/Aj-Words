import { useEffect, useRef, useState } from "react";
import { Check, CloudAlert, CloudOff, LoaderCircle } from "lucide-react";
import { AccountAvatar } from "@/components/account/AccountAvatar";
import { ACCOUNT_BUTTON_ID } from "@/components/account/AccountButton";
import { GoogleButton } from "@/components/account/GoogleButton";
import { LegalLink } from "@/components/LegalLink";
import { TaggedText } from "@/components/TaggedText";
import { ReminderSetting } from "@/components/reminders/ReminderSetting";
import { Button, Modal, cx } from "@/components/ui";
import type { Account } from "@/lib/account/useAccount";
import { panelStep, savingOf, type SavingState } from "@/lib/account/view";
import { useMessages } from "@/lib/i18n/context";
import styles from "./account.module.css";

const SAVING_ICONS: Record<SavingState, typeof Check> = {
  connecting: LoaderCircle,
  saved: Check,
  syncing: LoaderCircle,
  offline: CloudOff,
  refused: CloudAlert
};

interface AccountPanelProps {
  account: Account;
  open: boolean;
  /** Opened from a series in progress: what « Non » would do to it is said. */
  inExercise: boolean;
  onClose: () => void;
}

/**
 * Everything about the account, in one dialog the student opens: signing in,
 * the question of a first sign-in, the profile, the deletion. What it shows
 * follows the account's state (lib/account/view.ts).
 */
export function AccountPanel({ account, open, inExercise, onClose }: AccountPanelProps) {
  const messages = useMessages();
  const t = messages.account;
  const { state, prepareSignIn, sendNow, dismiss } = account;
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const step = panelStep(state, confirming);
  const contentRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef<typeof step>(null);

  // Firebase is loaded when the panel opens, not on the press: the browser
  // only lets a window open right after it.
  const signedOut = state.status === "signed-out";
  useEffect(() => {
    if (open && signedOut) {
      prepareSignIn();
    }
  }, [open, signedOut, prepareSignIn]);

  // The profile says whether the progress is saved: it is sent when asked.
  const signedIn = state.status === "signed-in";
  useEffect(() => {
    if (open && signedIn) {
      sendNow();
    }
  }, [open, signedIn, sendNow]);

  // The confirmation is about the account that was on screen.
  useEffect(() => {
    if (!open || state.status !== "signed-in") {
      setConfirming(false);
    }
  }, [open, state.status]);

  // The pressed button leaves with its step: the focus goes to what replaces
  // it, or the keyboard would fall out of the dialog.
  useEffect(() => {
    const before = shownStep.current;
    shownStep.current = open ? step : null;
    if (open && before !== null && before !== step) {
      contentRef.current?.focus();
    }
  }, [open, step]);

  // The dialog gives the focus back to what opened it, unless that has gone
  // meanwhile (the banner's button).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) {
      document.getElementById(ACCOUNT_BUTTON_ID)?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  const close = () => {
    dismiss();
    onClose();
  };

  const signOut = async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    await account.signOut();
    setSigningOut(false);
    onClose();
  };

  if (step === null) {
    return null;
  }

  const title = {
    "sign-in": t.signInTitle,
    ask: t.askTitle,
    profile: t.profileTitle,
    "confirm-delete": t.deleteTitle,
    deleting: t.profileTitle,
    pending: t.pendingTitle
  }[step];

  const errorText = !state.error
    ? null
    : state.error !== "closed"
      ? t.errors[state.error]
      : step === "sign-in"
        ? t.errors.closed
        : step === "pending"
          ? t.pendingCancelled
          : t.deleteCancelled;
  const saving = savingOf(state, open && account.hasUnsent());
  const SavingIcon = SAVING_ICONS[saving];
  const waiting = state.status === "signing-in";

  return (
    <Modal open={open} title={title} onClose={close}>
      <div ref={contentRef} tabIndex={-1} className={styles.panel}>
        {/* Always there, so that a message arriving later is read out. */}
        <div role="status" className={styles.messages}>
          {state.notice ? <p className={styles.note}>{t.notices[state.notice]}</p> : null}
          {errorText ? (
            <p className={cx(styles.note, state.error !== "closed" && styles.noteError)}>
              {errorText}
            </p>
          ) : null}
        </div>

        {step === "sign-in" ? (
          <>
            <p className={styles.lead}>{t.signInBody}</p>
            <div className={styles.actions}>
              <GoogleButton
                size="lg"
                aria-disabled={waiting}
                onClick={() => void account.signIn()}
              >
                {waiting ? t.signingIn : t.google}
              </GoogleButton>
              <p className={styles.small}>{waiting ? t.signingInHint : t.activityNotice}</p>
              <p className={styles.small}>
                <TaggedText
                  text={messages.legal.signIn}
                  tags={{ 1: (label) => <LegalLink>{label}</LegalLink> }}
                />
              </p>
            </div>
          </>
        ) : null}

        {step === "ask" ? (
          <>
            <p className={styles.lead}>{t.askBody}</p>
            {inExercise ? <p className={styles.lead}>{t.askExercise}</p> : null}
            <div className={styles.actions}>
              <Button size="lg" onClick={() => void account.answerLocalProgress(true)}>
                {t.askYes}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => void account.answerLocalProgress(false)}
              >
                {t.askNo}
              </Button>
            </div>
          </>
        ) : null}

        {step === "profile" ? (
          <>
            <div className={styles.identity}>
              <AccountAvatar user={state.user} large />
              <div className={styles.identityText}>
                {state.user?.firstName ? (
                  <strong className={styles.name} dir="auto">
                    {state.user.firstName}
                  </strong>
                ) : null}
                <p className={cx(styles.saving, saving === "saved" && styles.savingDone)}>
                  <SavingIcon size={17} aria-hidden="true" />
                  <span>{t.saving[saving]}</span>
                </p>
              </div>
            </div>
            <ReminderSetting account={account} />
            <div className={styles.actions}>
              <Button
                size="lg"
                variant="secondary"
                aria-disabled={signingOut}
                onClick={() => void signOut()}
              >
                {signingOut ? t.signingOut : t.signOut}
              </Button>
              {/* Nothing can be deleted before the account has answered. */}
              {state.status === "signed-in" ? (
                <button
                  type="button"
                  className={styles.quietDanger}
                  aria-disabled={signingOut}
                  onClick={() => {
                    if (signingOut) {
                      return;
                    }
                    dismiss();
                    setConfirming(true);
                  }}
                >
                  {t.deleteData}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {step === "confirm-delete" ? (
          <>
            <p className={styles.lead}>{t.deleteBody}</p>
            <p className={styles.lead}>
              <strong>{t.deleteForever}</strong>
            </p>
            <div className={styles.actions}>
              <Button size="lg" variant="danger" onClick={() => void account.deleteAccount()}>
                {t.deleteConfirm}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => {
                  dismiss();
                  setConfirming(false);
                }}
              >
                {t.deleteCancel}
              </Button>
            </div>
          </>
        ) : null}

        {step === "deleting" ? (
          <p className={styles.saving} role="status">
            <LoaderCircle size={17} aria-hidden="true" />
            <span>{t.deleting}</span>
          </p>
        ) : null}

        {step === "pending" ? (
          <>
            <p className={styles.lead}>{t.pendingBody}</p>
            <div className={styles.actions}>
              <Button size="lg" variant="danger" onClick={() => void account.deleteAccount()}>
                {t.pendingFinish}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
