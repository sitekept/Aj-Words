import { BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { ProgressSummary } from "@/components/ProgressSummary";
import { countDue } from "@/lib/srs";
import { Button, IconButton, cx } from "@/components/ui";
import { EXAMS, groupListsByExam } from "@/lib/exams";
import { UI_LOCALE } from "@/lib/formatting";
import type { WordList } from "@/types/vocabulary";

interface ListLibraryProps {
  /**
   * False in the curated-library build: the lists are shipped in the bundle and
   * testers only study them, so every path that would add, rename or remove one
   * is hidden. See lib/app-mode.ts.
   */
  canEdit: boolean;
  lists: WordList[];
  selectedListId: string | null;
  onCreate: () => void;
  onDelete: (listId: string) => void;
  onEdit: (list: WordList) => void;
  onSelect: (listId: string) => void;
}

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(UI_LOCALE, {
    month: "short",
    day: "numeric"
  }).format(new Date(value));

export function ListLibrary({
  canEdit,
  lists,
  selectedListId,
  onCreate,
  onDelete,
  onEdit,
  onSelect
}: ListLibraryProps) {
  const now = new Date().toISOString();

  // One section per exam (EXAM_IDS order), then « Mes listes » for lists
  // without one. A lone « Mes listes » group needs no heading: it keeps the
  // flat look of a library with no exam list.
  const groups = groupListsByExam(lists);
  const showHeadings = !(groups.length === 1 && groups[0].exam === null);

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
    <section className="library" aria-labelledby="library-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Bibliothèque</p>
          <h2 id="library-title">Listes de mots</h2>
        </div>
        {canEdit ? (
          <Button size="sm" icon={<Plus size={17} />} onClick={onCreate}>
            Nouvelle
          </Button>
        ) : null}
      </div>

      {groups.length ? (
        <div className="library-sections">
          {groups.map((group) => {
            const key = group.exam ?? "local";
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
                  {group.exam ? EXAMS[group.exam].label : "Mes listes"}
                </h3>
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
