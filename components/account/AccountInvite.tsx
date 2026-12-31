import { GoogleButton } from "@/components/account/GoogleButton";
import type { AccountState } from "@/lib/account/controller";
import { useMessages } from "@/lib/i18n/context";
import styles from "./account.module.css";

/** On the first screen, signed out: what an account is for, and Google at one press. */
export function AccountInvite({ state, onSignIn }: { state: AccountState; onSignIn: () => void }) {
  const t = useMessages().account;
  if (state.status !== "signed-out" && state.status !== "signing-in") {
    return null;
  }
  return (
    <section className={styles.invite} aria-labelledby="account-invite">
      <div>
        <h2 id="account-invite">{t.signInTitle}</h2>
        <p>{t.inviteBody}</p>
      </div>
      <GoogleButton size="lg" onClick={onSignIn}>
        {t.google}
      </GoogleButton>
    </section>
  );
}
