import { ArrowLeftRight, BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { ProgressSummary } from "@/components/ProgressSummary";
import { countDue } from "@/lib/srs";
import { Button, IconButton, cx } from "@/components/ui";
import { EXAMS, groupListsByExam, isExamId, type ExamId } from "@/lib/exams";
import { LIST_SECTION_INFO, groupListsBySection } from "@/lib/list-sections";
import { UI_LOCALE } from "@/lib/formatting";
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
   * shown by section; lists without an exam (« Mes listes ») always show, so
   * the maintainer can still author. `null` falls back to one group per exam.
   */
  exam: ExamId | null;
  lists: WordList[];
  selectedListId: string | null;
  onCreate: () => void;
  onDelete: (listId: string) => void;
  onEdit: (list: WordList) => void;
  onSelect: (listId: string) => void;
  onChangeExam: () => void;
}

/** Focus target after an exam is chosen (VocabularyApp). */
export const LIBRARY_HEADING_ID = "library-title";

interface LibraryGroup {
  key: string;
  title: string;
  description?: string;
  lists: WordList[];
}

/**
 * With an exam: its lists by section (LIST_SECTIONS order, empty sections
 * omitted), then « Mes listes ». Lists of the other exam are out of sight.
 * Without one: one group per exam, then « Mes listes ».
 */
const buildGroups = (
  lists: WordList[],
  exam: ExamId | null
): LibraryGroup[] => {
  const localLists = lists.filter((list) => !isExamId(list.exam));
  const local: LibraryGroup[] = localLists.length
    ? [{ key: "local", title: "Mes listes", lists: localLists }]
    : [];

  if (!exam) {
    return [
      ...groupListsByExam(lists).flatMap((group) =>
        group.exam
          ? [{ key: group.exam, title: EXAMS[group.exam].label, lists: group.lists }]
          : []
      ),
      ...local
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

  return [...sectionGroups, ...local];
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
  onChangeExam
}: ListLibraryProps) {
  const now = new Date().toISOString();

  // A lone « Mes listes » group needs no heading: it keeps the flat look of a
  // library with no exam list.
  const groups = buildGroups(lists, exam);
  const showHeadings = !(groups.length === 1 && groups[0].key === "local");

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

      {groups.length ? (
        <div className="library-sections">
          {groups.map((group) => {
            const key = group.key;
            const grid = (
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
                Créez une liste de mots, ou collez directement vos termes
                exportés depuis Quizlet. Vous pourrez ensuite la réviser en
                cartes mémo ou vous tester dessus.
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
              n&rsquo;est arrivée avec cette version. Signalez-le avec
              &laquo;&nbsp;Donner mon avis&nbsp;&raquo; : il n&rsquo;y a rien à
              faire de votre côté.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
