// The titles of the bundled lists and the words of their cards, to put names
// on the ids of the day documents. The bundle is big: loaded by import().

import type { ReactNode } from "react";
import { RichText } from "@/components/RichText";
import { getBuiltinList } from "@/lib/builtin-vocabulary";

export const listTitle = (listId: string): string => {
  if (listId === "local") {
    return "Listes créées dans l’app";
  }
  if (listId.startsWith("mock:")) {
    return "Examens blancs";
  }
  // An id nobody knows is a student's own writing at worst: not repeated.
  return getBuiltinList(listId)?.title ?? "Liste inconnue";
};

/** The card as a student sees it, formulas and drawings included. */
export const cardLabel = (cardId: string): ReactNode => {
  const list = getBuiltinList(cardId.replace(/-term-\d+$/, ""));
  const card = list?.items.find(({ id }) => id === cardId);
  if (!card || !list) {
    return "Carte inconnue";
  }
  const [first, second] = list.termFirst
    ? [card.translation, card.word]
    : [card.word, card.translation];
  return (
    <>
      <bdi>
        <RichText text={first} />
      </bdi>{" "}
      —{" "}
      <bdi>
        <RichText text={second} />
      </bdi>
    </>
  );
};

export type Names = { listTitle: typeof listTitle; cardLabel: typeof cardLabel };
