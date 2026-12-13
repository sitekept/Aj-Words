import { ArrowLeftRight, ArrowRight, BookOpen, Pencil, Plus, Timer, Trash2 } from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { ProgressSummary } from "@/components/ProgressSummary";
import { countDue } from "@/lib/srs";
import { Button, IconButton, cx } from "@/components/ui";
import { PERSONAL_LIBRARY, type LibraryChoice } from "@/lib/exam-choice";
import { EXAMS, groupListsByExam, isExamId } from "@/lib/exams";
import { LIST_SECTION_INFO, groupListsBySection } from "@/lib/list-sections";
import { groupListsByCourse } from "@/lib/courses";
import { UI_LOCALE } from "@/lib/formatting";
import { getProgress } from "@/lib/vocabulary-storage";
import type { MockExamRun } from "@/lib/mock-exams";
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
  /** The chosen exam's mock exams (lib/mock-exams.ts), shown first. */
  mockExams?: MockExamCard[];
  onStartMock?: (run: MockExamRun) => void;
}

/** What a mock exam's card shows (built by VocabularyApp). */
export interface MockExamCard {
  id: string;
  run: MockExamRun;
  title: string;
  questionCount: number;
  duration: string;
  /** A run whose clock is still going. */
  inProgress: boolean;
  /** Paused with « Pause » or « Retour », or waiting for its next part. */
  paused: boolean;
  lastResult: MockExamResult | null;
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
const buildCourseSubgroups = (lists: WordList[]): CourseSubgroup[] | undefined => {
  const groups = groupListsByCourse(lists);
  if (!groups.some((group) => group.course)) {
    return undefined;
  }

  return groups.map((group, index) => ({
    // The position keeps keys unique whatever the course name holds.
    key: `course-${index}`,
    title: group.course ?? "Autres listes",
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
  exam: LibraryChoice | null
): LibraryGroup[] => {
  // Every list without an exam: personal lists shipped in the bundle (course
  // terms, formulas…) and the ones created in the app, whatever the exam.
  const personalLists = lists.filter((list) => !isExamId(list.exam));
  const personal: LibraryGroup[] = personalLists.length
    ? [
        {
          key: PERSONAL_GROUP_KEY,
          title: "Listes personnalisées",
          description:
            "Tes cours, tes termes, tes formules : tout ce que tu veux apprendre en plus.",
          lists: personalLists,
          courses: buildCourseSubgroups(personalLists)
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
          ? [{ key: group.exam, title: EXAMS[group.exam].label, lists: group.lists }]
          : []
      ),
      ...personal
    ];
  }

  const sectionGroups = groupListsBySection(
    lists.filter((list) => list.exam === exam)
  ).map((group) =>
    group.section
      ? {
          key: group.section,
          title: LIST_SECTION_INFO[group.section].label,
          description: LIST_SECTION_INFO[group.section].description,
          lists: group.lists
        }
      : { key: "other", title: "Autres listes", lists: group.lists }
  );

  return sectionGroups;
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(UI_LOCALE, {
    month: "short",
    day: "numeric"
  }).format(new Date(value));

export function ListLibrary({
  canEdit,
  exam,
  lists,
  selectedListId,
  onCreate,
  onDelete,
  onEdit,
  onSelect,
  onChangeExam,
  mockExams = [],
  onStartMock
}: ListLibraryProps) {
  const now = new Date().toISOString();

  // A lone « Listes personnalisées » group needs no heading: it keeps the flat
  // look of a library with no exam list.
  const groups = buildGroups(lists, exam);
  // Course sub-headings need their section heading above them.
  const showHeadings = !(
    groups.length === 1 &&
    groups[0].key === PERSONAL_GROUP_KEY &&
    !groups[0].courses
  );

  // The greeting counts what the cards' « à revoir » badges count (countDue),
  // over the lists on screen, and points at the first of them, in display
  // order, that has something due — so it starts with « Mots » rather than
  // with whichever list happens to be biggest.
  const shownLists = groups.flatMap((group) => group.lists);
  const dueByList = shownLists.map((list) => ({
    list,
    due: countDue(list.items, now)
  }));
  const totalDue = dueByList.reduce((sum, entry) => sum + entry.due, 0);
  const nextList = dueByList.find((entry) => entry.due > 0)?.list ?? null;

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
          <strong dir="auto">{list.title}</strong>
          <small>
            {list.items.length} {list.items.length <= 1 ? "mot" : "mots"}
            {list.language ? ` · ${list.language}` : ""}
          </small>
        </span>
      </button>
      <ProgressSummary items={list.items} compact />
      <div className="list-card-footer">
        <span>
          Modifiée le {formatDate(list.updatedAt)}
          {countDue(list.items, now) > 0 ? (
            <>
              {" "}
              <span className="due-badge">
                {countDue(list.items, now)} à revoir
              </span>
            </>
          ) : null}
        </span>
        {canEdit ? (
          <div className="inline-actions">
            <IconButton
              label={`Modifier ${list.title}`}
              onClick={() => onEdit(list)}
            >
              <Pencil size={16} />
            </IconButton>
            <IconButton
              label={`Supprimer ${list.title}`}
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
          <p className="eyebrow">Bibliothèque</p>
          <h2 id={LIBRARY_HEADING_ID} tabIndex={-1}>
            Listes de mots
          </h2>
        </div>
        {canEdit ? (
          <Button size="sm" icon={<Plus size={17} />} onClick={onCreate}>
            Nouvelle
          </Button>
        ) : null}
      </div>

      {shownLists.length ? (
        <div className="library-greeting">
          <Mascot size={64} mood={totalDue ? "neutral" : "happy"} />
          <div className="library-greeting-copy">
            <p className="library-greeting-title">Bonjour&nbsp;!</p>
            {nextList ? (
              <>
                <p>
                  {totalDue <= 1
                    ? "1 mot t’attend aujourd’hui."
                    : `${totalDue} mots t’attendent aujourd’hui.`}
                </p>
                <p className="library-greeting-next">
                  Pour commencer&nbsp;: <strong dir="auto">{nextList.title}</strong>
                </p>
                <Button
                  className="library-greeting-button"
                  icon={<ArrowRight size={18} />}
                  onClick={() => onSelect(nextList.id)}
                >
                  Commencer
                </Button>
              </>
            ) : (
              <p>Tout est à jour pour aujourd’hui. Reviens demain&nbsp;!</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="exam-current">
        <p>
          <span className="exam-current-label">
            {exam === PERSONAL_LIBRARY ? "Révision" : "Examen"}
          </span>{" "}
          <strong>
            {exam === PERSONAL_LIBRARY
              ? "Listes personnalisées"
              : exam
                ? EXAMS[exam].label
                : "Aucun examen choisi"}
          </strong>
        </p>
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowLeftRight size={16} />}
          onClick={onChangeExam}
        >
          {exam ? "Changer d’examen" : "Choisir un examen"}
        </Button>
      </div>

      {mockExams.length && onStartMock ? (
        <section className="mock-exams" aria-labelledby="library-section-mocks">
          <h3 className="mock-exams-title" id="library-section-mocks">
            Examens blancs
          </h3>
          <p className="library-section-description">
            Au format officiel, chronométrés, corrigés à la fin.
          </p>
          <div className="mock-grid">
            {mockExams.map((mock) => (
              <button
                type="button"
                key={mock.id}
                className={cx("mock-card", mock.run === "complet" && "mock-card-full")}
                onClick={() => onStartMock(mock.run)}
              >
                <span className="mock-card-icon" aria-hidden="true">
                  <Timer size={18} />
                </span>
                <span className="mock-card-title">{mock.title}</span>
                <span className="mock-card-meta">
                  {mock.questionCount}{" "}
                  {mock.questionCount <= 1 ? "question" : "questions"} · {mock.duration}
                </span>
                {mock.inProgress ? (
                  <span className="mock-card-status mock-card-status-live">
                    {mock.paused ? "En pause" : "En cours"}
                  </span>
                ) : mock.lastResult ? (
                  <span className="mock-card-status">
                    Dernier&nbsp;: {mock.lastResult.correct}/{mock.lastResult.total}
                  </span>
                ) : null}
              </button>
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
                  return (
                    <section
                      className="library-course"
                      aria-labelledby={courseHeadingId}
                      key={course.key}
                    >
                      <h4
                        className="library-course-title"
                        id={courseHeadingId}
                        dir="auto"
                      >
                        {course.title}
                      </h4>
                      <div className="list-grid">
                        {course.lists.map(renderCard)}
                      </div>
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
          <h3>Aucune liste pour l&rsquo;instant</h3>
          {canEdit ? (
            <>
              <p>
                Crée une liste de mots, ou colle directement tes termes
                exportés depuis Quizlet. Tu pourras ensuite la réviser en
                cartes mémo ou te tester dessus.
              </p>
              <Button icon={<Plus size={18} />} onClick={onCreate}>
                Créer une liste
              </Button>
            </>
          ) : (
            // Nothing a tester can do about this: in a curated build the lists
            // come from the bundle, so an empty library means the deployment
            // shipped without them. Say so plainly instead of offering an
            // action that is not there.
            <p>
              Les listes sont fournies avec l&rsquo;application et aucune
              n&rsquo;est arrivée avec cette version. Signale-le avec
              &laquo;&nbsp;Donner mon avis&nbsp;&raquo; : il n&rsquo;y a rien à
              faire de ton côté.
            </p>
          )}
        </div>
      )}
    </section>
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
