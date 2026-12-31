// What went wrong, in the few kinds /tableau has a sentence for. Pure.

export type Problem =
  /** The account is not allowed to read. */
  | "refused"
  /** A Google quota is used up. */
  | "quota"
  | "offline"
  /** The Analytics permission has run out (one hour): ask again. */
  | "expired"
  /** Google Analytics does not know this property number. */
  | "property"
  | "popup-blocked"
  /** The sign-in window was closed: nothing to say. */
  | "cancelled"
  /** This address is not among the project's authorized domains. */
  | "domain"
  /** Another account was picked for the Analytics permission. */
  | "other-account"
  | "error";

const BY_CODE: Record<string, Problem> = {
  "permission-denied": "refused",
  "auth/user-disabled": "refused",
  "resource-exhausted": "quota",
  "auth/quota-exceeded": "quota",
  "auth/too-many-requests": "quota",
  unavailable: "offline",
  "auth/network-request-failed": "offline",
  "auth/popup-blocked": "popup-blocked",
  "auth/popup-closed-by-user": "cancelled",
  "auth/cancelled-popup-request": "cancelled",
  "auth/user-cancelled": "cancelled",
  "auth/unauthorized-domain": "domain",
  "auth/user-mismatch": "other-account"
};

/** An error thrown by the Firebase SDK, or by fetch. */
export const problemOf = (error: unknown): Problem => {
  const code =
    typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  if (typeof code === "string") {
    return BY_CODE[code.replace(/^firestore\//, "")] ?? "error";
  }
  // fetch() rejects with a TypeError when there is no network.
  return error instanceof TypeError ? "offline" : "error";
};

/** The status of a refused Analytics request. */
export const analyticsProblem = (status: number): Problem => {
  switch (status) {
    case 401:
      return "expired";
    case 403:
      return "refused";
    case 429:
      return "quota";
    case 400:
    case 404:
      return "property";
    default:
      return "error";
  }
};
