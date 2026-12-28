// The vowel points of the bundled lists (lib/niqqud-data.json), as their
// FRENCH version reads: the Hebrew version is for readers who need none.

import data from "./niqqud-data.json" with { type: "json" };
import type { VocabularyItem } from "@/types/vocabulary";
import { builtinLists } from "./builtin-vocabulary.ts";
import { courseExamPapers } from "./course-exam-papers.ts";
import { courseExamTexts } from "./course-exams.ts";
import { createNiqqud, type NiqqudData } from "./niqqud.ts";

/** Every text of a card that is shown through components/RichText.tsx. */
export const cardTexts = (item: VocabularyItem): string[] =>
  [
    item.word,
    item.translation,
    item.note,
    item.example,
    ...(item.altAnswers ?? []),
    ...(item.distractors ?? [])
  ].filter((text): text is string => Boolean(text));

/** The bundle's texts, and those of the course exams (lib/course-exams.ts). */
export const builtinTexts = (): string[] => [
  ...builtinLists.flatMap((list) => list.items.flatMap(cardTexts)),
  ...courseExamPapers.flatMap((paper) => courseExamTexts(paper, "fr"))
];

const builtinItemIds = new Set(
  builtinLists.flatMap((list) => list.items.map((item) => item.id))
);

/**
 * Whether these cards are bundled ones: a bundled list, or a local copy of one
 * (it keeps the card ids). A list typed in the app is shown as typed, even when
 * a word of it is also in the bundle: its vowels there may not be its own here.
 */
export const hasBuiltinCards = (items: VocabularyItem[]): boolean =>
  items.some((item) => builtinItemIds.has(item.id));

export const builtinNiqqud = createNiqqud(data as NiqqudData, builtinTexts());
