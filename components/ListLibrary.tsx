import { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Pencil,
  Plus,
  Timer,
  Trash2
} from "lucide-react";
import { LanguageButton } from "@/components/LanguageButton";
import { Mascot } from "@/components/Mascot";
import { TaggedText } from "@/components/TaggedText";
import { ProgressSummary } from "@/components/ProgressSummary";
import { countToReview } from "@/lib/srs";
import { Button, IconButton, cx } from "@/components/ui";
import { PERSONAL_LIBRARY, type LibraryChoice } from "@/lib/exam-choice";
import { examLabel, groupListsByExam, isExamId } from "@/lib/exams";
import { listSectionInfo, groupListsBySection } from "@/lib/list-sections";
import { groupListsByCourse } from "@/lib/courses";
import { uiLocale } from "@/lib/formatting";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { useCardDir } from "@/lib/useCardDir";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/locale";
import { getProgress } from "@/lib/vocabulary-storage";
import type { MockExamResult } from "@/lib/mock-exam-results";
import type { WordList } from "@/types/vocabulary";

interface ListLibraryProps {
  /**
   * False in the curated-library build: the lists are shipped in the bundle and
   * testers only study them, so every path that would add, rename or remove one
   * is hidden. See lib/app-mode.ts.
   */
  canEdit: boolean;
  /**
   * « On révise ? » and its button. False when the session of the day is above
   * it (components/daily/): a screen has one main action.
   */
  greeting?: boolean;
  /**
   * What was chosen on the welcome screen (lib/exam-choice.ts): an exam, whose
   * lists are shown by section, or « Listes personnalisées » (lists without an
   * exam: bundled course lists and the ones created in the app), grouped by
   * course. `null` falls back to one group per exam, then the personal lists.
   */
  exam: LibraryChoice | null;
  lists: WordList[];
  selectedListId: string | null;
  onCreate: () => void;
  onDelete: (listId: string) => void;
  onEdit: (list: WordList) => void;
  onSelect: (listId: string) => void;
  onChangeExam: () => void;
  /** The « Langue » control, beside « Changer d'examen » (LanguageButton). */
  onChangeLanguage?: () => void;
  /** The chosen exam's mock exams (lib/mock-exams.ts), shown first. */
  mockExams?: MockExamCard[];
  /** The exams of a course (lib/course-exams.ts), shown inside its block. */
  courseExams?: CourseExamCard[];
  /** `id`: the card's (a mock exam's or a course exam's). */
  onStartMock?: (id: string) => void;
}

/** What a mock exam's card shows (built by VocabularyApp). */
export interface MockExamCard {
  id: string;
  /** « Examen complet » gets its own look. */
  full?: boolean;
  title: string;
  questionCount: number;
  duration: string;
  /** A run whose clock is still going. */
  inProgress: boolean;
  /** Paused with « Pause » or « Retour », or waiting for its next part. */
  paused: boolean;
  lastResult: MockExamResult | null;
}

/** A course exam's card, and the lists whose course block it belongs to. */
export interface CourseExamCard extends MockExamCard {
  listPrefix: string;
}

/** Focus target after an exam is chosen (VocabularyApp). */
export const LIBRARY_HEADING_ID = "library-title";

const PERSONAL_GROUP_KEY = "personal";

interface LibraryGroup {
  key: string;
  title: string;
  description?: string;
  lists: WordList[];
  /**
   * « Listes personnalisées » only, and only once a list has a course: one
   * sub-group per course, then « Autres listes ». Absent ⇒ one flat grid.
   */
  courses?: CourseSubgroup[];
}

interface CourseSubgroup {
  key: string;
  title: string;
  lists: WordList[];
}

/** Sub-groups by course, or undefined while no list has a course. */
const buildCourseSubgroups = (
  lists: WordList[],
  messages: Messages,
  locale: Locale
): CourseSubgroup[] | undefined => {
  const groups = groupListsByCourse(lists, locale);
  if (!groups.some((group) => group.course)) {
    return undefined;
  }

  return groups.map((group, index) => ({
    // The position keeps keys unique whatever the course name holds.
    key: `course-${index}`,
    title: group.course ?? messages.library.otherLists,
    lists: group.lists
  }));
};

/**
 * With an exam: its lists by section (LIST_SECTIONS order, empty sections
 * omitted); every other list is out of sight. With « Listes personnalisées »:
 * the lists without an exam, by course. Without a choice: one group per exam,
 * then « Listes personnalisées ».
 */
const buildGroups = (
  lists: WordList[],
  exam: LibraryChoice | null,
  messages: Messages,
  locale: Locale
): LibraryGroup[] => {
  // Every list without an exam: personal lists shipped in the bundle (course
  // terms, formulas…) and the ones created in the app, whatever the exam.
  const personalLists = lists.filter((list) => !isExamId(list.exam));
  const personal: LibraryGroup[] = personalLists.length
    ? [
        {
          key: PERSONAL_GROUP_KEY,
          title: messages.library.current.personalName,
          description: messages.library.personalDescription,
          lists: personalLists,
          courses: buildCourseSubgroups(personalLists, messages, locale)
        }
      ]
    : [];

  if (exam === PERSONAL_LIBRARY) {
    return personal;
  }

  if (!exam) {
    return [
      ...groupListsByExam(lists).flatMap((group) =>
        group.exam
          ? [{ key: group.exam, title: examLabel(group.exam, messages), lists: group.lists }]
          : []
      ),
      ...personal
    ];
  }

  const sectionGroups = groupListsBySection(
    lists.filter((list) => list.exam === exam)
  ).map((group) => {
    if (!group.section) {
      return { key: "other", title: messages.library.otherLists, lists: group.lists };
    }

    const info = listSectionInfo(group.section, messages);
    return {
      key: group.section,
      title: info.label,
      description: info.description,
      lists: group.lists
    };
  });

  return sectionGroups;
};

const formatDate = (value: string, locale: Locale) =>
  new Intl.DateTimeFormat(uiLocale(locale), {
    month: "short",
    day: "numeric"
  }).format(new Date(value));

export function ListLibrary({
  canEdit,
  greeting = true,
  exam,
  lists,
  selectedListId,
  onCreate,
  onDelete,
  onEdit,
  onSelect,
  onChangeExam,
  onChangeLanguage,
  mockExams = [],
  courseExams = [],
  onStartMock
}: ListLibraryProps) {
  const messages = useMessages();
  const t = messages.library;
  const locale = useLocale();
  const dirOf = useCardDir();
  const now = new Date().toISOString();

  // A lone « Listes personnalisées » group needs no heading: it keeps the flat
  // look of a library with no exam list.
  const groups = buildGroups(lists, exam, messages, locale);
  // Course sub-headings need their section heading above them.
  const showHeadings = !(
    groups.length === 1 &&
    groups[0].key === PERSONAL_GROUP_KEY &&
    !groups[0].courses
  );

  // The greeting counts what the cards' « à revoir » badges count (cards already
  // studied and due, never a list nobody has started),
  // over the lists on screen, and points at the first of them, in display
  // order, that has something due — so it starts with « Mots » rather than
  // with whichever list happens to be biggest.
  const shownLists = groups.flatMap((group) => group.lists);
  const dueByList = shownLists.map((list) => ({
    list,
    due: countToReview(list.items, now)
  }));
  // A course is closed until it is opened, so the panel first shows the
  // subjects and not every list. The open list's course opens by itself (the
  // student finds their place on the way back); a lone course starts open.
  // Keyed by title: a new course must not shift the others.
  const courses = groups.flatMap((group) => group.courses ?? []);
  const [courseOpen, setCourseOpen] = useState<Record<string, boolean>>({});
  const selectedCourse = courses.find((course) =>
    course.lists.some((list) => list.id === selectedListId)
  )?.title;
  useEffect(() => {
    if (selectedCourse !== undefined) {
      setCourseOpen((open) => ({ ...open, [selectedCourse]: true }));
    }
  }, [selectedListId, selectedCourse]);
  const isCourseOpen = (title: string) => courseOpen[title] ?? courses.length === 1;

  const totalDue = dueByList.reduce((sum, entry) => sum + entry.due, 0);
  // Nothing to review: the first list with cards never seen, to move on.
  const nextList =
    dueByList.find((entry) => entry.due > 0)?.list ??
    shownLists.find((list) => list.items.some((item) => item.attempts === 0)) ??
    null;

  const renderCard = (list: WordList) => (
    <article
      className={cx(
        "list-card",
        list.id === selectedListId && "list-card-active"
      )}
      key={list.id}
    >
      <button
        type="button"
        className="list-card-main"
        onClick={() => onSelect(list.id)}
      >
        <ListRing items={list.items} />
        <span>
          <strong dir={dirOf(list.title)}>{list.title}</strong>
          <small>
            {t.card.wordCount(list.items.length)}
            {list.language ? t.card.language(list.language) : ""}
          </small>
        </span>
      </button>
      <ProgressSummary items={list.items} compact />
      <div className="list-card-footer">
        <span>
          {t.card.modified(formatDate(list.updatedAt, locale))}
          {countToReview(list.items, now) > 0 ? (
            <>
              {" "}
              <span className="due-badge">
                {t.card.due(countToReview(list.items, now))}
              </span>
            </>
          ) : null}
        </span>
        {canEdit ? (
          <div className="inline-actions">
            <IconButton
              label={t.card.edit(list.title)}
              onClick={() => onEdit(list)}
            >
              <Pencil size={16} />
            </IconButton>
            <IconButton
              label={t.card.delete(list.title)}
              variant="danger"
              onClick={() => onDelete(list.id)}
            >
              <Trash2 size={16} />
            </IconButton>
          </div>
        ) : null}
      </div>
    </article>
  );

  return (
    <section className="library" aria-labelledby={LIBRARY_HEADING_ID}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">{t.eyebrow}</p>
          <h2 id={LIBRARY_HEADING_ID} tabIndex={-1}>
            {t.title}
          </h2>
        </div>
        {canEdit ? (
          <Button size="sm" icon={<Plus size={17} />} onClick={onCreate}>
            {t.create}
          </Button>
        ) : null}
      </div>

      {greeting && shownLists.length ? (
        <div className="library-greeting">
          <Mascot size={64} mood={totalDue ? "neutral" : "happy"} />
          <div className="library-greeting-copy">
            <p className="library-greeting-title">{t.greeting.title}</p>
            {nextList ? (
              <>
                <p>
                  {totalDue ? t.greeting.due(totalDue) : t.greeting.nothingDue}
                </p>
                <p className="library-greeting-next">
                  <TaggedText
                    text={t.greeting.next}
                    tags={{ 1: () => <strong dir={dirOf(nextList.title)}>{nextList.title}</strong> }}
                  />
                </p>
                <Button
                  className="library-greeting-button"
                  icon={<ArrowRight size={18} className="icon-mirror" />}
                  onClick={() => onSelect(nextList.id)}
                >
                  {t.greeting.start}
                </Button>
              </>
            ) : (
              <p>{t.greeting.allDone}</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="exam-current">
        <p>
          <span className="exam-current-label">
            {exam === PERSONAL_LIBRARY ? t.current.personalLabel : t.current.examLabel}
          </span>{" "}
          <strong>
            {exam === PERSONAL_LIBRARY
              ? t.current.personalName
              : exam
                ? examLabel(exam, messages)
                : t.current.none}
          </strong>
        </p>
        <div className="exam-current-actions">
          <Button
            variant="secondary"
            size="sm"
            icon={<ArrowLeftRight size={16} />}
            onClick={onChangeExam}
          >
            {exam ? t.current.change : t.current.choose}
          </Button>
          {onChangeLanguage ? <LanguageButton onClick={onChangeLanguage} /> : null}
        </div>
      </div>

      {mockExams.length && onStartMock ? (
        <section className="mock-exams" aria-labelledby="library-section-mocks">
          <h3 className="mock-exams-title" id="library-section-mocks">
            {t.mock.title}
          </h3>
          <p className="library-section-description">
            {t.mock.description}
          </p>
          <div className="mock-grid">
            {mockExams.map((mock) => (
              <MockCard key={mock.id} mock={mock} onStart={onStartMock} />
            ))}
          </div>
        </section>
      ) : null}

      {groups.length ? (
        <div className="library-sections">
          {groups.map((group) => {
            const key = group.key;
            const grid = group.courses ? (
              <div className="library-courses">
                {group.courses.map((course) => {
                  const courseHeadingId = `library-${key}-${course.key}`;
                  const open = isCourseOpen(course.title);
                  const exams = onStartMock
                    ? courseExams.filter((exam) =>
                        course.lists.some((list) => list.id.startsWith(exam.listPrefix))
                      )
                    : [];
                  const due = course.lists.reduce(
                    (sum, list) => sum + countToReview(list.items, now),
                    0
                  );
                  return (
                    <section
                      className="library-course"
                      aria-labelledby={courseHeadingId}
                      key={course.key}
                    >
                      <h4 className="library-course-heading">
                        <button
                          type="button"
                          className="library-course-toggle"
                          aria-expanded={open}
                          onClick={() =>
                            setCourseOpen((state) => ({ ...state, [course.title]: !open }))
                          }
                        >
                          <span
                            className="library-course-title"
                            id={courseHeadingId}
                            dir={locale === "he" ? "rtl" : "auto"}
                          >
                            {course.title}
                          </span>{" "}
                          <span className="library-course-count">
                            {t.courseCount(course.lists.length)}
                            {exams.length ? ` · ${t.courseExams.count(exams.length)}` : null}
                          </span>{" "}
                          {due > 0 ? (
                            <span className="due-badge">{t.card.due(due)}</span>
                          ) : null}
                          <ChevronDown
                            size={20}
                            className="library-course-chevron"
                            aria-hidden="true"
                          />
                        </button>
                      </h4>
                      {open && exams.length && onStartMock ? (
                        <details className="course-exams">
                          <summary>
                            <Timer size={18} aria-hidden="true" />
                            <span>{t.courseExams.title(exams.length)}</span>
                            <ChevronDown
                              size={20}
                              className="course-exams-chevron"
                              aria-hidden="true"
                            />
                          </summary>
                          <p className="library-section-description">
                            {t.courseExams.description}
                          </p>
                          <div className="mock-grid">
                            {exams.map((exam) => (
                              <MockCard key={exam.id} mock={exam} onStart={onStartMock} />
                            ))}
                          </div>
                        </details>
                      ) : null}
                      {open ? (
                        <div className="list-grid">{course.lists.map(renderCard)}</div>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="list-grid">{group.lists.map(renderCard)}</div>
            );

            if (!showHeadings) {
              return <div key={key}>{grid}</div>;
            }

            const headingId = `library-section-${key}`;
            return (
              <section
                className="library-section"
                aria-labelledby={headingId}
                key={key}
              >
                <h3 className="library-section-title" id={headingId}>
                  {group.title}
                </h3>
                {group.description ? (
                  <p className="library-section-description">
                    {group.description}
                  </p>
                ) : null}
                {grid}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <BookOpen size={28} />
          <h3>{t.empty.title}</h3>
          {canEdit ? (
            <>
              <p>{t.empty.text}</p>
              <Button icon={<Plus size={18} />} onClick={onCreate}>
                {t.empty.create}
              </Button>
            </>
          ) : (
            // Nothing a tester can do about this: in a curated build the lists
            // come from the bundle, so an empty library means the deployment
            // shipped without them. Say so plainly instead of offering an
            // action that is not there.
            <p>{t.empty.curated}</p>
          )}
        </div>
      )}
    </section>
  );
}

function MockCard({
  mock,
  onStart
}: {
  mock: MockExamCard;
  onStart: (id: string) => void;
}) {
  const t = useMessages().library;

  return (
    <button
      type="button"
      className={cx("mock-card", mock.full && "mock-card-full")}
      onClick={() => onStart(mock.id)}
    >
      <span className="mock-card-icon" aria-hidden="true">
        <Timer size={18} />
      </span>
      <span className="mock-card-title">{mock.title}</span>
      <span className="mock-card-meta">{t.mock.meta(mock.questionCount, mock.duration)}</span>
      {mock.inProgress ? (
        <span className="mock-card-status mock-card-status-live">
          {mock.paused ? t.mock.paused : t.mock.live}
        </span>
      ) : mock.lastResult ? (
        <span className="mock-card-status">
          {t.mock.last(mock.lastResult.correct, mock.lastResult.total)}
        </span>
      ) : null}
    </button>
  );
}

/**
 * Share of mastered words as a ring, in place of the old book icon. Purely
 * visual: the card's progress summary already gives the counts in text.
 */
function ListRing({ items }: { items: WordList["items"] }) {
  const progress = getProgress(items);
  const percent = progress.total
    ? Math.round((progress.mastered / progress.total) * 100)
    : 0;

  return (
    <span
      className="list-ring"
      aria-hidden="true"
      style={{ ["--ring" as string]: `${percent * 3.6}deg` }}
    >
      <span>{percent}%</span>
    </span>
  );
}
