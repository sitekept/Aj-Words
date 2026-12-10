// The course a personal list belongs to (« Maths », « Physique »…): free text,
// set in the list form or in the bundle, used to split « Listes
// personnalisées » into one sub-group per course. Pure module, no imports —
// same shape as lib/list-sections.ts, testable under `node --test`.
//
// Unlike an exam or a section, a course is not a closed registry: it is
// whatever the learner types. Two spellings that differ only by case, accents
// or spacing (« maths », « Maths ») land in the same group, and a course typed
// in the form takes the spelling already in use (`resolveCourse`).

/** Longest course name kept; anything beyond is cut. */
export const COURSE_MAX_LENGTH = 60;

// Pinned like UI_LOCALE (lib/formatting.ts), kept local so this module stays
// import-free.
const COURSE_LOCALE = "fr-FR";

/**
 * A course name as stored: trimmed, inner whitespace collapsed, at most
 * COURSE_MAX_LENGTH characters. `undefined` for anything else (not a string,
 * empty, only spaces), so a list without a course keeps the shape it had
 * before the field existed.
 */
export const normalizeCourse = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }

  const course = value.replace(/\s+/g, " ").trim().slice(0, COURSE_MAX_LENGTH).trim();
  return course || undefined;
};

/** The grouping key of a course: case-, accent- and spacing-insensitive. */
const courseKey = (course: string): string =>
  course
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase(COURSE_LOCALE);

export interface CourseGroup<T> {
  /** The course's display spelling (`pickSpelling`); `null` for no course. */
  course: string | null;
  lists: T[];
}

/**
 * The spelling a group is shown with, whatever the order of its lists (which
 * changes as lists are edited): the most used one, ties going to the one that
 * sorts first with capitals first (« Physique » before « physique »).
 */
const pickSpelling = (spellings: readonly string[]): string => {
  const counts = new Map<string, number>();
  for (const spelling of spellings) {
    counts.set(spelling, (counts.get(spelling) ?? 0) + 1);
  }

  return [...counts.entries()].sort(
    ([a, countA], [b, countB]) =>
      countB - countA ||
      a.localeCompare(b, COURSE_LOCALE, { caseFirst: "upper", numeric: true })
  )[0][0];
};

const compareCourses = (a: string, b: string) =>
  a.localeCompare(b, COURSE_LOCALE, { sensitivity: "base", numeric: true });

/**
 * One group per course, in alphabetical order (French collation, « Maths 2 »
 * before « Maths 10 »), then a trailing `null` group for lists without a
 * course. Empty groups are omitted and the order of lists inside a group is
 * preserved.
 */
export const groupListsByCourse = <T extends { course?: unknown }>(
  lists: readonly T[]
): CourseGroup<T>[] => {
  const groups = new Map<string, { spellings: string[]; lists: T[] }>();
  const others: T[] = [];

  for (const list of lists) {
    const course = normalizeCourse(list.course);
    if (!course) {
      others.push(list);
      continue;
    }

    const key = courseKey(course);
    const group = groups.get(key);
    if (group) {
      group.spellings.push(course);
      group.lists.push(list);
    } else {
      groups.set(key, { spellings: [course], lists: [list] });
    }
  }

  const sorted: CourseGroup<T>[] = [...groups.values()]
    .map((group) => ({ course: pickSpelling(group.spellings), lists: group.lists }))
    .sort((a, b) => compareCourses(a.course as string, b.course as string));

  return others.length ? [...sorted, { course: null, lists: others }] : sorted;
};

/** Every distinct course of `lists`, alphabetically: the form's suggestions. */
export const listCourses = (lists: readonly { course?: unknown }[]): string[] =>
  groupListsByCourse(lists).flatMap((group) => (group.course ? [group.course] : []));

/**
 * The course to store for what was typed in the form: normalized, and taking
 * the spelling of a course already in `existing` when it is the same course
 * (« physique » → « Physique »), so the library never shows two spellings.
 * `undefined` when nothing was typed.
 */
export const resolveCourse = (
  raw: unknown,
  existing: readonly string[]
): string | undefined => {
  const course = normalizeCourse(raw);
  if (!course) {
    return undefined;
  }

  const key = courseKey(course);
  return existing.find((candidate) => courseKey(candidate) === key) ?? course;
};
