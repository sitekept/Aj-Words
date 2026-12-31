import { X } from "lucide-react";
import { Button, IconButton } from "@/components/ui";
import type { AccountState } from "@/lib/account/controller";
import { bannerOf } from "@/lib/account/view";
import { useMessages } from "@/lib/i18n/context";
import styles from "./account.module.css";

interface AccountBannerProps {
  state: AccountState;
  onOpen: () => void;
  onDismiss: () => void;
}

/**
 * What happened to the account while its panel is closed (the sign-in expired,
 * a question still without an answer…). Never blocks anything; VocabularyApp
 * does not render it during an exercise.
 */
export function AccountBanner({ state, onOpen, onDismiss }: AccountBannerProps) {
  const messages = useMessages();
  const t = messages.account;
  const banner = bannerOf(state);
  if (!banner) {
    return null;
  }

  const text = {
    notice: () => (banner.kind === "notice" ? t.notices[banner.notice] : ""),
    error: () => (banner.kind === "error" ? t.errors[banner.error] : ""),
    ask: () => t.askTitle,
    pending: () => t.pendingBody
  }[banner.kind]();
  const action =
    banner.action &&
    {
      "sign-in": t.bannerSignIn,
      retry: t.bannerRetry,
      answer: t.bannerAnswer,
      finish: t.bannerFinish
    }[banner.action];

  return (
    <div className={styles.banner} role="status">
      <p>{text}</p>
      {action ? (
        <Button size="sm" variant="outline" onClick={onOpen}>
          {action}
        </Button>
      ) : null}
      {banner.kind === "notice" || banner.kind === "error" ? (
        <IconButton label={messages.ui.close} onClick={onDismiss}>
          <X size={18} />
        </IconButton>
      ) : null}
    </div>
  );
}
