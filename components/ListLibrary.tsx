import {
  ArrowLeftRight,
  BookOpen,
  ChevronRight,
  Pencil,
  Plus,
  Timer,
  Trash2
} from "lucide-react";
import { ProgressSummary } from "@/components/ProgressSummary";
import { countDue } from "@/lib/srs";
import { Button, IconButton, cx } from "@/components/ui";
import { EXAMS, groupListsByExam, isExamId, type ExamId } from "@/lib/exams";
import { LIST_SECTION_INFO, groupListsBySection } from "@/lib/list-sections";
import { groupListsByCourse } from "@/lib/courses";
import { UI_LOCALE } from "@/lib/formatting";
import { MOCK_SCORE_MAX, mockExamLabel } from "@/lib/mock-exam";
import type { WordList } from "@/types/vocabulary";

interface ListLibraryProps {
  /**
   * False in the curated-library build: the lists are shipped in the bundle and
   * testers only study them, so every path that would add, rename or remove one
   * is hidden. See lib/app-mode.ts.
   */
  canEdit: boolean;
  /**
   * The exam chosen on the welcome screen (lib/exam-choice.ts). Its lists are
   * shown by section; lists without an exam (« Listes personnalisées »:
   * bundled personal lists and the ones created in the app) always show.
   * `null` falls back to one group per exam.
   */
  exam: ExamId | null;
  lists: WordList[];
  /**
   * The chosen exam's « Examen de test », as one draw of it measures: shown
   * above the sections in both builds (it adds no content, so it is no
   * authoring path). Null hides it: no exam chosen, or no bundled card.
   */
  mockExam: MockExamSummary | null;
  selectedListId: string | null;
  onCreate: () => void;
  onDelete: (listId: string) => void;
  onEdit: (list: WordList) => void;
  onSelect: (listId: string) => void;
  onChangeExam: () => void;
  onStartMockExam: (exam: ExamId) => void;
}

export interface MockExamSummary {
  exam: ExamId;
  questionCount: number;
  durationMs: number;
}

const MOCK_EXAM_DESCRIPTION_ID = "mock-exam-description";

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
 * omitted), then « Listes personnalisées ». Lists of the other exam are out of
 * sight. Without one: one group per exam, then « Listes personnalisées ».
 */
const buildGroups = (
  lists: WordList[],
  exam: ExamId | null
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

  return [...sectionGroups, ...personal];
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
  mockExam,
  selectedListId,
  onCreate,
  onDelete,
  onEdit,
  onSelect,
  onChangeExam,
  onStartMockExam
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
        <span className="list-icon" aria-hidden="true">
          <BookOpen size={19} />
        </span>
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

      <div className="exam-current">
        <p>
          <span className="exam-current-label">Examen</span>{" "}
          <strong>{exam ? EXAMS[exam].label : "Aucun examen choisi"}</strong>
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

      {mockExam && mockExam.exam === exam ? (
        // Named by its title alone (« Examen de test — AMIRNET »); the length,
        // time and scale are its description.
        <button
          type="button"
          className="mock-exam-entry"
          aria-label={mockExamLabel(mockExam.exam)}
          aria-describedby={MOCK_EXAM_DESCRIPTION_ID}
          onClick={() => onStartMockExam(mockExam.exam)}
        >
          <span className="mock-exam-entry-icon" aria-hidden="true">
            <Timer size={22} />
          </span>
          <span className="mock-exam-entry-text">
            <strong>Examen de test</strong>
            <small id={MOCK_EXAM_DESCRIPTION_ID}>
              {mockExam.questionCount} questions tirées de toutes les listes{" "}
              {mockExam.exam.toUpperCase()} ·{" "}
              {Math.max(1, Math.round(mockExam.durationMs / 60_000))} min · note
              estimée sur {MOCK_SCORE_MAX}
            </small>
          </span>
          <ChevronRight className="mock-exam-entry-arrow" size={20} aria-hidden="true" />
        </button>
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
