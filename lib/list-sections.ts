// The kind of exercise a list holds, inside its exam. The home screen shows one
// entry per section of the chosen exam. Pure module — same shape as
// lib/quiz-modes.ts and lib/exams.ts: adding a section starts here (and its
// texts in lib/i18n/<locale>/exams.ts).
//
// The section mirrors the question types of the real exams (NITE, see
// docs/SOURCES.md): vocabulary and connectors are what sentence completion
// tests, and sentence completion and restatement are question types of both
// AMIRNET and YAEL.

import { MESSAGES, type Messages } from "./i18n/index.ts";

export const LIST_SECTIONS = [
  "vocabulary",
  "connectors",
  "completion",
  "restatement"
] as const;

export type ListSection = (typeof LIST_SECTIONS)[number];

export interface ListSectionInfo {
  /** Heading on the exam's home screen. */
  label: string;
  /** One line under the heading. */
  description: string;
}

/**
 * The section's heading and description in the language of `messages`
 * (French by default): what a component uses.
 */
export const listSectionInfo = (
  section: ListSection,
  messages: Messages = MESSAGES.fr
): ListSectionInfo => messages.exams.sections[section];

/** In French, from the dictionary. A component uses `listSectionInfo`. */
export const LIST_SECTION_INFO: Record<ListSection, ListSectionInfo> = {
  vocabulary: listSectionInfo("vocabulary"),
  connectors: listSectionInfo("connectors"),
  completion: listSectionInfo("completion"),
  restatement: listSectionInfo("restatement")
};

const sectionSet = new Set<string>(LIST_SECTIONS);

export const isListSection = (value: unknown): value is ListSection =>
  typeof value === "string" && sectionSet.has(value);

export const normalizeListSection = (value: unknown): ListSection | undefined =>
  isListSection(value) ? value : undefined;

export interface SectionGroup<T> {
  section: ListSection | null;
  lists: T[];
}

/**
 * One group per section, in `LIST_SECTIONS` order, then a trailing `null`
 * group for lists without a (valid) section. Empty groups are omitted and the
 * order of lists inside a group is preserved.
 */
export const groupListsBySection = <T extends { section?: unknown }>(
  lists: readonly T[]
): SectionGroup<T>[] => {
  const groups: SectionGroup<T>[] = [];

  for (const section of LIST_SECTIONS) {
    const matching = lists.filter((list) => list.section === section);
    if (matching.length) {
      groups.push({ section, lists: matching });
    }
  }

  const others = lists.filter((list) => !isListSection(list.section));
  if (others.length) {
    groups.push({ section: null, lists: others });
  }

  return groups;
};
