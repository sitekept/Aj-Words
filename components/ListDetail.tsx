"use client";

import { useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Timer,
  Trash2,
  Volume2
} from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { ProgressSummary } from "@/components/ProgressSummary";
import { StatusBadge } from "@/components/StatusBadge";
import { TestHistory } from "@/components/TestHistory";
import { countDue } from "@/lib/srs";
import { getProgress } from "@/lib/vocabulary-storage";
import { examPaceFor } from "@/lib/exams";
import { authoredChoiceKind, isRestatementItem, listSupportsChoice } from "@/lib/quiz-options";
import { hasRichMarkup, plainText } from "@/lib/rich-text";
import { RichText } from "@/components/RichText";
import { canSpeak, resolveSpeechLangs, speak } from "@/lib/speech";
import { useSpeechVoices } from "@/lib/useSpeechVoices";
import { Button, IconButton } from "@/components/ui";
import type {
  LearningStatus,
  QuizDirection,
  QuizMode,
  TestHistoryEntry,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";

interface ListDetailProps {
  /**
   * False in the curated-library build: the words ship in the bundle, so
   * everything that would change them is hidden. "Réinitialiser la progression"
   * deliberately stays — that is progress, not content, and starting a list over
   * is an ordinary study move. See lib/app-mode.ts.
   */
  canEdit: boolean;
  direction: QuizDirection;
  list: WordList;
  onAddWord: () => void;
  onBack: () => void;
  onDeleteList: () => void;
  onDeleteWord: (itemId: string) => void;
  onDirectionChange: (direction: QuizDirection) => void;
  onEditList: () => void;
  onEditWord: (item: VocabularyItem) => void;
  onResetProgress: () => void;
  onReviewTest: (entry: TestHistoryEntry) => void;
  onStartFlashcards: () => void;
  onStartQuiz: (mode: QuizMode) => void;
}

type StatusFilter = "all" | LearningStatus;

// Labels only: `value` is matched against the persisted `status` field.
const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "new", label: "Nouveaux" },
  { value: "learning", label: "En cours" },
  { value: "mastered", label: "Acquis" }
];

export function ListDetail({
  canEdit,
  direction,
  list,
  onAddWord,
  onBack,
  onDeleteList,
  onDeleteWord,
  onDirectionChange,
  onEditList,
  onEditWord,
  onResetProgress,
  onReviewTest,
  onStartFlashcards,
  onStartQuiz
}: ListDetailProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // 0 until mounted on a speech-capable browser; bumps once voices load.
  const speechVersion = useSpeechVoices();
  const speechLangs = resolveSpeechLangs(list.language);

  // Maths and code are never read aloud: TeX source is no speech.
  const speakButton = (text: string, lang: string | undefined) =>
    speechVersion > 0 && lang && canSpeak(lang) && !hasRichMarkup(text) ? (
      <IconButton
        label={`Écouter « ${text} »`}
        onClick={() => speak(text, lang)}
      >
        <Volume2 size={16} />
      </IconButton>
    ) : null;

  // Reset the word filters when the user switches to a different list.
  const [filterListId, setFilterListId] = useState(list.id);
  if (filterListId !== list.id) {
    setFilterListId(list.id);
    setQuery("");
    setStatusFilter("all");
  }

  const hasWords = list.items.length > 0;
  // Must agree with QuizRunner: offering "Multiple choice" for a list that
  // cannot fill four distinct options would silently fall back to written.
  // Gap-fill cards count too: they are asked as choice among the list's words.
  const hasChoiceSet = listSupportsChoice(list.items, direction);
  // A restatement list is multiple choice only: QuizRunner never types a
  // restatement card, so « Quiz écrit » would be a choice quiz under a false
  // name, and the direction toggle would change nothing. Decided from the
  // cards, with the same predicate QuizRunner uses (every card
  // restatement-shaped), never from `section`: the two cannot disagree. The
  // bundle test guarantees every card of a "restatement" list is one.
  const choiceOnly = hasWords && list.items.every(isRestatementItem);
  // Some restatement cards among others: « Test mixte » still asks those as
  // choice, so its description must say so.
  const hasRestatements = !choiceOnly && list.items.some(isRestatementItem);
  // The same cards on a course list are questions with traps (an entry, a
  // T-account…), not restatements: the help names them so.
  const authoredAreRestatements = list.items.some(
    (item) => isRestatementItem(item) && authoredChoiceKind(item.word, list) === "restatement"
  );
  const authoredName = authoredAreRestatements
    ? { plural: "Les reformulations", verbs: "une phrase se choisit, elle ne se tape pas" }
    : { plural: "Les questions à pièges", verbs: "elles se choisissent, elles ne se tapent pas" };
  // Formulas and code are graded by choice, never typed (QuizRunner's
  // answerRequiresChoice): say so where the written quiz is described.
  const hasMarkedUpCards = list.items.some(
    (item) => hasRichMarkup(item.word) || hasRichMarkup(item.translation),
  );
  // The timed mode simulates a real exam, so only exam lists offer it, at the
  // official pace of the list's section.
  const examInfo = list.exam ? examPaceFor(list.exam, list.section) : null;
  const dueCount = countDue(list.items, new Date().toISOString());

  const normalizedQuery = query.trim().toLowerCase();
  const isFiltering = normalizedQuery.length > 0 || statusFilter !== "all";
  const visibleItems = list.items.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return (
      item.word.toLowerCase().includes(normalizedQuery) ||
      item.translation.toLowerCase().includes(normalizedQuery) ||
      (item.note?.toLowerCase().includes(normalizedQuery) ?? false) ||
      (item.example?.toLowerCase().includes(normalizedQuery) ?? false) ||
      (item.tags?.some((tag) => tag.toLowerCase().includes(normalizedQuery)) ??
        false)
    );
  });

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
  };

  const confirmWordDelete = (item: VocabularyItem) => {
    if (window.confirm(`Supprimer « ${plainText(item.word)} » de cette liste ?`)) {
      onDeleteWord(item.id);
    }
  };

  return (
    <section className="detail" aria-labelledby="detail-title">
      <div className="mobile-back">
        <Button variant="ghost" size="sm" icon={<ArrowLeft size={17} />} onClick={onBack}>
          Listes
        </Button>
      </div>

      <header className="detail-header">
        <DetailRing items={list.items} />
        <div className="detail-title">
          <p className="eyebrow">{list.language || "Vocabulaire"}</p>
          <h1 id="detail-title">{list.title}</h1>
        </div>
        <div className="header-actions">
          {hasWords ? (
            <IconButton label="Réinitialiser la progression" onClick={onResetProgress}>
              <RotateCcw size={18} />
            </IconButton>
          ) : null}
          {canEdit ? (
            <>
              <IconButton label="Modifier la liste" onClick={onEditList}>
                <Pencil size={18} />
              </IconButton>
              <IconButton
                label="Supprimer la liste"
                variant="danger"
                onClick={onDeleteList}
              >
                <Trash2 size={18} />
              </IconButton>
            </>
          ) : null}
        </div>
      </header>

      <ProgressSummary items={list.items} />

      {hasWords && dueCount === 0 ? (
        <p className="muted">Rien à revoir pour le moment — tu es à jour</p>
      ) : null}

      {choiceOnly ? null : (
        <div
          className="inline-actions quiz-direction-toggle"
          role="group"
          aria-label="Sens des questions"
        >
          <Button
            size="sm"
            variant={direction === "forward" ? "primary" : "ghost"}
            aria-pressed={direction === "forward"}
            onClick={() => onDirectionChange("forward")}
          >
            Mot → Traduction
          </Button>
          <Button
            size="sm"
            variant={direction === "reverse" ? "primary" : "ghost"}
            aria-pressed={direction === "reverse"}
            onClick={() => onDirectionChange("reverse")}
          >
            Traduction → Mot
          </Button>
        </div>
      )}

      {/* One entry point for the "test" mode, not two. "Review (n)" and
          "Test me" both dispatched onStartQuiz("test") and were shown side by
          side whenever anything was due — two buttons, one behaviour. The label
          now just reflects whether there is anything due. What each mode
          actually does is explained in the <details> below rather than in a
          `title`: a title would win the accessible-name computation, so each
          button would announce its whole description instead of its label. */}
      <div className="mode-grid" aria-label="Modes d'étude">
        <Button
          className="mode-primary"
          icon={<Mascot size={44} />}
          onClick={() => onStartQuiz("test")}
          disabled={!hasWords}
        >
          {dueCount > 0 ? `Réviser (${dueCount})` : "Me tester"}
          <ModeHint>
            {dueCount > 0
              ? "Les mots à revoir aujourd’hui d’abord"
              : "Un test rapide sur la liste"}
          </ModeHint>
        </Button>
        <Button
          variant="secondary"
          icon={<Layers size={18} />}
          onClick={onStartFlashcards}
          disabled={!hasWords}
        >
          Cartes mémo
          <ModeHint>Retourne, glisse</ModeHint>
        </Button>
        {choiceOnly ? null : (
          <Button
            variant="secondary"
            icon={<Brain size={18} />}
            onClick={() => onStartQuiz("written")}
            disabled={!hasWords}
          >
            Quiz écrit
            <ModeHint>Tape la réponse</ModeHint>
          </Button>
        )}
        <Button
          variant="secondary"
          icon={<ListChecks size={18} />}
          onClick={() => onStartQuiz("choice")}
          disabled={!hasChoiceSet}
        >
          Choix multiple
          <ModeHint>Quatre propositions</ModeHint>
        </Button>
        <Button
          variant="secondary"
          icon={<Shuffle size={18} />}
          onClick={() => onStartQuiz("mixed")}
          disabled={!hasChoiceSet}
        >
          Test mixte
          <ModeHint>Écrit et choix</ModeHint>
        </Button>
        <Button
          variant="secondary"
          icon={<BookOpen size={18} />}
          onClick={() => onStartQuiz("full-review")}
          disabled={!hasWords}
        >
          Révision complète
          <ModeHint>Toute la liste</ModeHint>
        </Button>
        {examInfo ? (
          <Button
            variant="secondary"
            icon={<Timer size={18} />}
            onClick={() => onStartQuiz("exam")}
            disabled={!hasWords}
          >
            Chrono examen
            <ModeHint>Au rythme de l’examen</ModeHint>
          </Button>
        ) : null}
      </div>

      {/* A disabled button with no explanation is just inert, and a tooltip
          would not help: browsers do not reliably show `title` on disabled
          elements. */}
      {hasWords && !hasChoiceSet ? (
        <p className="muted">
          Les modes à choix multiple demandent au moins quatre réponses
          différentes dans la liste, du côté interrogé.
        </p>
      ) : null}

      {/* Nothing used to say what these modes do, which is the first thing a
          newcomer asks. Collapsed by default so it costs no room, and a native
          <details> needs no JavaScript and is keyboard-accessible. */}
      <details className="mode-help">
        <summary>À quoi correspond chaque mode ?</summary>
        <dl>
          <dt>{dueCount > 0 ? "Réviser" : "Me tester"}</dt>
          <dd>
            Interroge en priorité les mots à revoir aujourd&rsquo;hui, puis ceux
            que tu n&rsquo;as pas encore acquis.
          </dd>
          <dt>Cartes mémo</dt>
          <dd>
            Des cartes à retourner : glisse vers la droite si c&rsquo;est
            acquis, vers la gauche si c&rsquo;est à revoir.
          </dd>
          {choiceOnly ? null : (
            <>
              <dt>Quiz écrit</dt>
              <dd>
                Tu tapes la réponse. Les accents et les majuscules ne
                comptent pas, mais l&rsquo;orthographe doit être exacte.
                {hasRestatements
                  ? ` ${authoredName.plural} restent à choix multiple : ${authoredName.verbs}.`
                  : null}
                {hasMarkedUpCards
                  ? " Quand la réponse est une formule ou du code, elle reste à choix multiple : tu tapes seulement le nom."
                  : null}
              </dd>
            </>
          )}
          <dt>Choix multiple</dt>
          <dd>Tu choisis parmi quatre réponses proposées.</dd>
          <dt>Test mixte</dt>
          <dd>
            {choiceOnly
              ? authoredAreRestatements
                ? "Sur cette liste, toutes les questions sont à choix multiple : une reformulation se choisit, elle ne se tape pas."
                : "Sur cette liste, toutes les questions sont à choix multiple : les pièges se choisissent, ils ne se tapent pas."
              : hasRestatements
                ? `Alterne choix multiple et réponse à taper d\u2019une question à l\u2019autre ; ${authoredName.plural.toLowerCase()} restent toujours à choix multiple.`
                : "Alterne choix multiple et réponse à taper d\u2019une question à l\u2019autre."}
          </dd>
          <dt>Révision complète</dt>
          <dd>
            Passe toute la liste dans un ordre aléatoire, sans tenir compte des
            échéances.
          </dd>
          {examInfo ? (
            <>
              <dt>Chrono examen</dt>
              <dd>
                Une série de {examInfo.seriesLength} questions au rythme de
                l&rsquo;examen ({examInfo.secondsPerQuestion}&nbsp;s par question),
                en choix multiple dès que possible. À la fin du temps, la série
                s&rsquo;arrête et les questions sans réponse ne comptent pas
                dans ta progression.
              </dd>
            </>
          ) : null}
        </dl>
        {choiceOnly ? (
          <p className="muted">
            Ici, chaque question montre une phrase et propose quatre
            reformulations : une seule garde le sens de la phrase.
          </p>
        ) : (
          <p className="muted">
            Le sens des questions ci-dessus (mot → traduction, ou l&rsquo;inverse)
            est mémorisé pour cette liste.
          </p>
        )}
      </details>

      <TestHistory entries={list.testHistory} items={list.items} onReview={onReviewTest} />

      <section className="word-section" aria-labelledby="words-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Termes</p>
            <h2 id="words-heading">Mots</h2>
          </div>
          {canEdit ? (
            <Button size="sm" icon={<Plus size={17} />} onClick={onAddWord}>
              Ajouter un mot
            </Button>
          ) : null}
        </div>

        {list.items.length ? (
          <>
            <input
              type="search"
              aria-label="Rechercher un mot"
              placeholder="Rechercher un mot"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div
              className="inline-actions"
              role="group"
              aria-label="Filtrer les mots par statut"
            >
              {STATUS_FILTERS.map((option) => (
                <Button
                  key={option.value}
                  size="sm"
                  variant={statusFilter === option.value ? "primary" : "ghost"}
                  aria-pressed={statusFilter === option.value}
                  onClick={() => setStatusFilter(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            {isFiltering ? (
              <p className="muted">
                {visibleItems.length} {visibleItems.length <= 1 ? "mot" : "mots"} sur{" "}
                {list.items.length}
              </p>
            ) : null}
            {visibleItems.length ? (
              <>
                <div className="word-list">
                  {visibleItems.map((item) => (
                    <article className="word-row" key={item.id}>
                      <div className="word-copy">
                        <div className="word-pair">
                          <div className="word-side">
                            <strong dir="auto">
                              <RichText text={item.word} />
                            </strong>
                            {speakButton(item.word, speechLangs.word)}
                          </div>
                          <div className="word-side">
                            <span dir="auto">
                              <RichText text={item.translation} />
                            </span>
                            {speakButton(item.translation, speechLangs.translation)}
                          </div>
                        </div>
                        {item.note ? (
                          <p className="muted word-note" dir="auto">
                            <RichText text={item.note} />
                          </p>
                        ) : null}
                        {item.example ? (
                          <p className="muted word-note word-example" dir="auto">
                            <RichText text={item.example} />
                          </p>
                        ) : null}
                        {item.tags?.length ? (
                          <div className="tag-chips">
                            {item.tags.map((tag) => (
                              <span className="tag-chip" key={tag} dir="auto">
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div className="word-controls">
                        <StatusBadge status={item.status} />
                        {canEdit ? (
                          <div className="inline-actions">
                            <IconButton
                              label={`Modifier ${plainText(item.word)}`}
                              onClick={() => onEditWord(item)}
                            >
                              <Pencil size={16} />
                            </IconButton>
                            <IconButton
                              label={`Supprimer ${plainText(item.word)}`}
                              variant="danger"
                              onClick={() => confirmWordDelete(item)}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
                {canEdit ? (
                  <div className="word-list-actions">
                    <Button
                      variant="secondary"
                      icon={<Plus size={18} />}
                      onClick={onAddWord}
                    >
                      Ajouter un mot
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="empty-state">
                <Search size={28} />
                <h3>Aucun mot ne correspond</h3>
                <p className="muted">Essaie une autre recherche, ou efface les filtres.</p>
                <Button variant="secondary" onClick={clearFilters}>
                  Effacer les filtres
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="empty-state">
            <BookOpen size={28} />
            <h3>Aucun mot dans cette liste</h3>
            {canEdit ? (
              <>
                <p className="muted">
                  Ajoute des mots ici pour commencer à l&rsquo;étudier.
                </p>
                <Button icon={<Plus size={18} />} onClick={onAddWord}>
                  Ajouter un mot
                </Button>
              </>
            ) : (
              <p className="muted">
                Cette liste est arrivée vide avec l&rsquo;application.
                Signale-le avec &laquo;&nbsp;Donner mon avis&nbsp;&raquo;.
              </p>
            )}
          </div>
        )}
      </section>
    </section>
  );
}

/**
 * A one-line description under a mode label. `aria-hidden` on purpose: the
 * button's accessible name stays exactly its label (« Cartes mémo »,
 * « Réviser (3) »…), which screen readers announce and the e2e specs match
 * exactly; the full descriptions are in « À quoi correspond chaque mode ? ».
 */
function ModeHint({ children }: { children: string }) {
  return (
    <span className="mode-hint" aria-hidden="true">
      {children}
    </span>
  );
}

/** Mastered share as a ring beside the title. Visual only: the progress
 * summary under the header gives the same counts in text. */
function DetailRing({ items }: { items: VocabularyItem[] }) {
  const progress = getProgress(items);
  const share = progress.total ? progress.mastered / progress.total : 0;

  return (
    <div
      className="detail-ring"
      aria-hidden="true"
      style={{ ["--ring" as string]: `${Math.round(share * 360)}deg` }}
    >
      <span>
        <strong>{progress.mastered}</strong>
        <small>sur {progress.total}</small>
      </span>
    </div>
  );
}
