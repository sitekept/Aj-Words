// What a Firebase failure means for the student or for the sync. Pure: it only
// reads the `code` of whatever was thrown.

export type SignInErrorKind =
  /** The student closed the Google window: nothing to explain. */
  | "closed"
  /** The browser refused to open it: a second press usually works. */
  | "blocked"
  | "network"
  /** This address is not in Firebase's authorized domains (or Google sign-in is off). */
  | "domain"
  /** Deletion: the window was confirmed with another Google account. */
  | "wrong-account"
  /** The device refused to set the other account's progress aside. */
  | "storage"
  | "unknown";

/** Failures of the database, as the sync has to treat them. */
export type DbErrorKind =
  /** Later: offline, quota, contention, or anything not named below. */
  | "retry"
  /** The rules refused. Also what a write says when the profile is gone. */
  | "refused"
  /** The sign-in is no longer valid. */
  | "session";

export const errorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" ? code : "";
};

const SIGN_IN_KINDS: Record<string, SignInErrorKind> = {
  "auth/popup-closed-by-user": "closed",
  "auth/cancelled-popup-request": "closed",
  "auth/user-cancelled": "closed",
  "auth/popup-blocked": "blocked",
  "auth/operation-not-supported-in-this-environment": "blocked",
  "auth/web-storage-unsupported": "blocked",
  "auth/network-request-failed": "network",
  "auth/timeout": "network",
  "auth/internal-error": "network",
  "auth/unauthorized-domain": "domain",
  "auth/app-not-authorized": "domain",
  "auth/operation-not-allowed": "domain",
  "auth/user-mismatch": "wrong-account",
  // Firestore: the profile could not be opened.
  unavailable: "network",
  unknown: "network",
  "deadline-exceeded": "network"
};

/** A chunk of Firebase that did not load: `import()` has no code of its own. */
const isLoadFailure = (error: unknown): boolean => {
  const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
  return (
    name === "ChunkLoadError" ||
    (typeof message === "string" &&
      /dynamically imported module|importing a module|loading chunk|failed to fetch/i.test(message))
  );
};

export const signInErrorKind = (error: unknown): SignInErrorKind =>
  SIGN_IN_KINDS[errorCode(error)] ?? (isLoadFailure(error) ? "network" : "unknown");

export const needsRecentSignIn = (error: unknown): boolean =>
  errorCode(error) === "auth/requires-recent-login";

const SESSION_CODES = new Set([
  "unauthenticated",
  "auth/user-token-expired",
  "auth/invalid-user-token",
  "auth/user-disabled",
  "auth/user-not-found",
  "auth/null-user"
]);

/**
 * Firestore lite reports a cut connection as « unknown », so everything that is
 * not named is « later »: at worst a write is tried again, and none of them
 * counts twice.
 */
export const dbErrorKind = (error: unknown): DbErrorKind => {
  const code = errorCode(error);
  if (SESSION_CODES.has(code)) {
    return "session";
  }
  return code === "permission-denied" || code === "not-found" || code === "invalid-argument"
    ? "refused"
    : "retry";
};
