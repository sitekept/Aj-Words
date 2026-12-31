"use client";

import { useCallback, useEffect, useState } from "react";
import {
  answerOf,
  claimedBy,
  readAgreement,
  writeAgreement,
  type Agreement,
  type AgreementStore
} from "@/lib/agreement";
import { NEXT_ENABLED } from "@/lib/features";

const deviceStore = (): AgreementStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Accepted on this device, read at the moment of a press. */
export const hasAccepted = (): boolean => readAgreement(deviceStore())?.accepted === true;

/** The one agreement (lib/agreement.ts), as it stands for this account. */
export const useAgreement = (uid: string | null) => {
  // Undefined until the device has been read.
  const [saved, setSaved] = useState<Agreement | null | undefined>(undefined);

  const keep = useCallback((next: Agreement | null) => {
    setSaved(next);
    writeAgreement(deviceStore(), next, new Date().toISOString());
  }, []);

  useEffect(() => {
    if (NEXT_ENABLED) {
      setSaved(readAgreement(deviceStore()));
    }
  }, []);

  useEffect(() => {
    const claimed = claimedBy(saved ?? null, uid);
    if (claimed && claimed !== saved) {
      keep(claimed);
    }
  }, [saved, uid, keep]);

  const answer = answerOf(saved ?? null, uid);
  return {
    accepted: answer?.accepted === true,
    /** Nobody here has answered yet. */
    unanswered: saved !== undefined && !answer,
    reply: useCallback((accepted: boolean) => keep({ accepted, owner: uid }), [keep, uid]),
    forget: useCallback(() => keep(null), [keep])
  };
};
