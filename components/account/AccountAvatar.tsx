import { useState } from "react";
import { UserRound } from "lucide-react";
import { cx } from "@/components/ui";
import type { AccountState } from "@/lib/account/controller";
import styles from "./account.module.css";

/**
 * The photo of the Google session; the initial when there is none or when it
 * does not load (offline), a plain figure while the name is not known yet.
 */
export function AccountAvatar({ user, large }: { user: AccountState["user"]; large?: boolean }) {
  // The address that failed, so another account's photo gets its own chance.
  const [failed, setFailed] = useState<string | null>(null);
  const photo = user?.photoUrl && user.photoUrl !== failed ? user.photoUrl : null;
  const initial = user ? [...user.firstName][0]?.toUpperCase() : undefined;

  return (
    <span className={cx(styles.avatar, large && styles.avatarLarge)} aria-hidden="true">
      {photo ? (
        // Google's own small picture, shown as it is: nothing for next/image to
        // resize, and its server must not relay a student's photo.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(photo)}
        />
      ) : (
        initial ?? <UserRound size={large ? 30 : 18} />
      )}
    </span>
  );
}
