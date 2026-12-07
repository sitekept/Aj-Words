// The kind of exercise a list holds, inside its exam. The home screen shows one
// entry per section of the chosen exam. Pure module, no imports — same shape
// as lib/quiz-modes.ts and lib/exams.ts: adding a section starts here.
//
// The section mirrors the question types of the real exams (NITE, see
// docs/SOURCES.md): vocabulary and connectors are what sentence completion
// tests, and sentence completion and restatement are question types of both
// AMIRNET and YAEL.

export const LIST_SECTIONS = [
  "vocabulary",
  "connectors",
  "completion",
  "restatement"
] as const;

export type ListSection = (typeof LIST_SECTIONS)[number];

export interface ListSectionInfo {
  /** Heading on the exam's home screen (UI language: French). */
  label: string;
  /** One line under the heading. */
  description: string;
}

export const LIST_SECTION_INFO: Record<ListSection, ListSectionInfo> = {
  vocabulary: {
    label: "Mots",
    description: "Le vocabulaire que testent les phrases à compléter."
  },
  connectors: {
    label: "Connecteurs",
    description: "Les mots de liaison : opposition, cause, condition…"
  },
  completion: {
    label: "Phrases à compléter",
    description: "Une phrase, un mot manquant, quatre propositions."
  },
  restatement: {
    label: "Reformulation",
    description: "Une phrase, quatre reformulations : une seule garde le sens."
  }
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
