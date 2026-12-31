import { AccountAvatar } from "@/components/account/AccountAvatar";
import { GoogleButton } from "@/components/account/GoogleButton";
import { Button, cx } from "@/components/ui";
import type { AccountState } from "@/lib/account/controller";
import { useMessages } from "@/lib/i18n/context";
import styles from "./account.module.css";

/** Focus target when the panel closes and what opened it is gone (AccountPanel). */
export const ACCOUNT_BUTTON_ID = "account-button";

interface AccountButtonProps {
  state: AccountState;
  /** The top bar already holds « Nouvelle liste »: only the figure on a phone. */
  compact?: boolean;
  onOpen: () => void;
  /** Signed out: straight to Google. */
  onSignIn: () => void;
}

/** The top bar's account control: « Se connecter », or the student's face and first name. */
export function AccountButton({ state, compact, onOpen, onSignIn }: AccountButtonProps) {
  const t = useMessages().account;
  if (state.status === "off") {
    return null;
  }

  const signedOut = state.status === "signed-out" || state.status === "signing-in";
  const firstName = state.user?.firstName ?? "";

  // One id in every state: the panel gives the focus back to it, whoever is
  // signed in by then.
  if (signedOut) {
    return (
      <GoogleButton
        id={ACCOUNT_BUTTON_ID}
        className={cx(styles.button, compact && styles.compact)}
        size="sm"
        aria-haspopup="dialog"
        onClick={onSignIn}
      >
        <span className={styles.buttonLabel}>{t.signIn}</span>
      </GoogleButton>
    );
  }
  return (
    <Button
      id={ACCOUNT_BUTTON_ID}
      className={cx(styles.button, styles.buttonSignedIn, compact && styles.compact)}
      variant="outline"
      size="sm"
      aria-haspopup="dialog"
      aria-label={t.open(firstName)}
      onClick={onOpen}
    >
      <AccountAvatar user={state.user} />
      {firstName ? (
        <span className={styles.buttonLabel} dir="auto">
          {firstName}
        </span>
      ) : null}
    </Button>
  );
}
