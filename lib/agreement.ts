// The one agreement of Mila: « Accepter » or « Refuser », asked on the first
// visit, before any account. It covers what the account keeps, what the coach
// sends to Google, being 18 or older outside Europe (Google's terms), and
// Google Analytics. Nothing asks again afterwards. Pure, storage injected; a
// storage failure never throws.
//
// The answer belongs to a person and a phone can change hands: the first
// account to sign in takes it, and another account is asked again.

export type AgreementStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** `mila.`, never `ajwords.v1.`: lib/locale.ts reads that one as an old tester. */
export const AGREEMENT_KEY = "mila.agreement";
/** Bumped when the text's meaning changes: everyone is asked again. */
export const AGREEMENT_VERSION = 1;

export interface Agreement {
  accepted: boolean;
  /** The account it belongs to; null until one signs in. Stays on the device. */
  owner: string | null;
}

export const readAgreement = (store: AgreementStore | null): Agreement | null => {
  try {
    const saved = JSON.parse(store?.getItem(AGREEMENT_KEY) ?? "null") as Record<string, unknown> | null;
    if (saved?.version !== AGREEMENT_VERSION || typeof saved.accepted !== "boolean") {
      return null;
    }
    return {
      accepted: saved.accepted,
      owner: typeof saved.owner === "string" && saved.owner ? saved.owner : null
    };
  } catch {
    return null;
  }
};

/** Null forgets it. A device that cannot keep it asks again on the next visit. */
export const writeAgreement = (
  store: AgreementStore | null,
  agreement: Agreement | null,
  at: string
): void => {
  try {
    if (agreement) {
      store?.setItem(AGREEMENT_KEY, JSON.stringify({ version: AGREEMENT_VERSION, ...agreement, at }));
    } else {
      store?.removeItem(AGREEMENT_KEY);
    }
  } catch {
    // Kept in memory for this visit.
  }
};

/** The answer of whoever is here: another account's says nothing about them. */
export const answerOf = (agreement: Agreement | null, uid: string | null): Agreement | null =>
  agreement && uid && agreement.owner && agreement.owner !== uid ? null : agreement;

/** The first account to sign in takes an answer « Accepter » as its own. */
export const claimedBy = (agreement: Agreement | null, uid: string | null): Agreement | null =>
  agreement?.accepted && uid && !agreement.owner ? { ...agreement, owner: uid } : agreement;
