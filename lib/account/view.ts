// What the account shows for each of its states (components/account/). Pure.

import type { AccountNotice, AccountState } from "./controller.ts";
import type { SignInErrorKind } from "./errors.ts";

export type PanelStep =
  | "sign-in"
  | "ask"
  | "profile"
  | "confirm-delete"
  | "deleting"
  | "pending";

/** What the panel holds; null when the feature is off. `confirming`: « Supprimer mes données » was pressed. */
export const panelStep = (state: AccountState, confirming: boolean): PanelStep | null => {
  switch (state.status) {
    case "off":
      return null;
    case "signed-out":
    case "signing-in":
      return "sign-in";
    case "asking":
      return "ask";
    case "starting":
      return "profile";
    case "signed-in":
      return confirming ? "confirm-delete" : "profile";
    case "deleting":
      return "deleting";
    case "deletion-pending":
      return "pending";
  }
};

export type SavingState = "connecting" | "saved" | "syncing" | "offline" | "refused";

/** `unsent`: answers wait on this device. « Enregistrée » is only said once they left. */
export const savingOf = ({ status, sync }: AccountState, unsent: boolean): SavingState => {
  if (sync === "idle") {
    return status === "starting" ? "connecting" : unsent ? "syncing" : "saved";
  }
  return sync;
};

export type AccountBanner =
  | { kind: "notice"; notice: AccountNotice; action: "sign-in" | null }
  | { kind: "error"; error: SignInErrorKind; action: "retry" }
  /** The first sign-in waits for its answer. */
  | { kind: "ask"; action: "answer" }
  | { kind: "pending"; action: "finish" };

/** What to say outside the panel, while it is closed; null: nothing. */
export const bannerOf = ({ status, error, notice }: AccountState): AccountBanner | null => {
  if (status === "asking") {
    return { kind: "ask", action: "answer" };
  }
  if (status === "deletion-pending") {
    return { kind: "pending", action: "finish" };
  }
  if (error && error !== "closed") {
    return { kind: "error", error, action: "retry" };
  }
  return notice
    ? { kind: "notice", notice, action: notice === "session-ended" ? "sign-in" : null }
    : null;
};
