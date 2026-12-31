import { GoogleButton } from "@/components/account/GoogleButton";
import { LegalLink } from "@/components/LegalLink";
import { TaggedText } from "@/components/TaggedText";
import type { AccountState } from "@/lib/account/controller";
import { useMessages } from "@/lib/i18n/context";
import styles from "./account.module.css";

/** On the first screen, signed out: what an account is for, and Google at one press. */
export function AccountInvite({ state, onSignIn }: { state: AccountState; onSignIn: () => void }) {
  const messages = useMessages();
  const t = messages.account;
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
      <p className={styles.small}>
        <TaggedText
          text={messages.legal.signIn}
          tags={{ 1: (label) => <LegalLink>{label}</LegalLink> }}
        />
      </p>
    </section>
  );
}
