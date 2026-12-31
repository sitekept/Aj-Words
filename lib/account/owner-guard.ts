// « Is the progress on this device still that of the account this tab opened
// with? » The account code asks before each step. (The store has its own guard
// on the same key, `createListsTab` in lib/vocabulary-storage.ts: it must
// protect the lists even in a build without accounts.)

import type { KeyValueStorage } from "../local-backup.ts";
import { readOwner } from "./device-data.ts";

export interface OwnerGuard {
  /** True: this tab must not write nor merge anything any more, only reload. */
  changed(): boolean;
  /** This tab changed the owner itself, and what it holds in memory is right. */
  accept(): void;
}

export const createOwnerGuard = (
  storage: KeyValueStorage,
  onAccept: () => void = () => undefined
): OwnerGuard => {
  let owner = readOwner(storage);
  return {
    changed: () => readOwner(storage) !== owner,
    accept: () => {
      owner = readOwner(storage);
      onAccept();
    }
  };
};
