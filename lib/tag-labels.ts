// How a card tag is shown. The tags stay French in the data (« nom »,
// « opposition »…: lib/relation-tags.ts compares them), so the dictionary
// (`tags` screen) is a table keyed by the French tag. A tag with no entry — one
// typed by a user — is shown as typed.

import { MESSAGES, type Messages } from "./i18n/index.ts";

export const tagLabel = (tag: string, messages: Messages = MESSAGES.fr): string => {
  const labels: Record<string, string> = messages.tags;
  return Object.prototype.hasOwnProperty.call(labels, tag) ? labels[tag] : tag;
};
