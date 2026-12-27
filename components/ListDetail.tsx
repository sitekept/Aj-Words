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
import { NiqqudToggle } from "@/components/NiqqudToggle";
import { ProgressSummary } from "@/components/ProgressSummary";
import { StatusBadge } from "@/components/StatusBadge";
import { TestHistory } from "@/components/TestHistory";
import { countToReview } from "@/lib/srs";
import { getProgress } from "@/lib/vocabulary-storage";
import { examPaceFor } from "@/lib/exams";
import { authoredChoiceKind, isRestatementItem, listSupportsChoice } from "@/lib/quiz-options";
import { hasRichMarkup, plainText } from "@/lib/rich-text";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { useCardDir, useFieldDir } from "@/lib/useCardDir";
import { tagLabel } from "@/lib/tag-labels";
import { RichText } from "@/components/RichText";
import { canSpeak, resolveSpeechLangs, speak, speechLangOf } from "@/lib/speech";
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

// `value` is matched against the persisted `status` field; the labels are
// read from the dictionary (`listDetail.words.filters`).
const STATUS_FILTER_VALUES: StatusFilter[] = ["all", "new", "learning", "mastered"];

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
  const messages = useMessages();
  const t = messages.listDetail;
  const locale = useLocale();
  const dirOf = useCardDir();
  const fieldDirOf = useFieldDir();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // 0 until mounted on a speech-capable browser; bumps once voices load.
  const speechVersion = useSpeechVoices();
  const speechLangs = resolveSpeechLangs(list.language);

  // The two sides of a row, in reading order. A `termFirst` list is written
  // answer first (`word`), question second: turned here, and its `language`
  // (« Hébreu / Français ») names the question's language, then the answer's.
  const wordSide = (item: VocabularyItem) => item.word;
  const translationSide = (item: VocabularyItem) => item.translation;
  const [first, second] = list.termFirst
    ? [translationSide, wordSide]
    : [wordSide, translationSide];

  // Maths and code are never read aloud: TeX source is no speech.
  const speakButton = (text: string, lang: string | undefined) =>
    speechVersion > 0 && lang && canSpeak(lang) && !hasRichMarkup(text) ? (
      <IconButton
        label={t.listen(text)}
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
  const authoredKind = authoredAreRestatements ? "restatement" : "traps";
  // Formulas and code are graded by choice, never typed (QuizRunner's
  // answerRequiresChoice): say so where the written quiz is described.
  const hasMarkedUpCards = list.items.some(
    (item) => hasRichMarkup(item.word) || hasRichMarkup(item.translation),
  );
  // The timed mode simulates a real exam, so only exam lists offer it, at the
  // official pace of the list's section.
  const examInfo = list.exam ? examPaceFor(list.exam, list.section) : null;
  const dueCount = countToReview(list.items, new Date().toISOString());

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
      (item.tags?.some(
        (tag) =>
          tag.toLowerCase().includes(normalizedQuery) ||
          tagLabel(tag, messages).toLowerCase().includes(normalizedQuery)
      ) ??
        false)
    );
  });

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
  };

  const confirmWordDelete = (item: VocabularyItem) => {
    if (window.confirm(t.words.confirmDelete(plainText(item.word, messages)))) {
      onDeleteWord(item.id);
    }
  };

  return (
    <section className="detail" aria-labelledby="detail-title">
      <div className="mobile-back">
        <Button variant="ghost" size="sm" icon={<ArrowLeft size={17} className="icon-mirror" />} onClick={onBack}>
          {t.back}
        </Button>
      </div>

      <header className="detail-header">
        <DetailRing items={list.items} />
        <div className="detail-title">
          <p className="eyebrow">{list.language || t.defaultLanguage}</p>
          <h1 id="detail-title" dir={locale === "he" ? dirOf(list.title) : undefined}>
            {list.title}
          </h1>
        </div>
        <div className="header-actions">
          {hasWords ? (
            <IconButton label={t.reset} onClick={onResetProgress}>
              <RotateCcw size={18} />
            </IconButton>
          ) : null}
          {canEdit ? (
            <>
              <IconButton label={t.editList} onClick={onEditList}>
                <Pencil size={18} />
              </IconButton>
              <IconButton
                label={t.deleteList}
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

      {dueCount === 0 && list.items.some((item) => item.attempts > 0) ? (
        <p className="muted">{t.upToDate}</p>
      ) : null}

      {choiceOnly ? null : (
        <div
          className="inline-actions quiz-direction-toggle"
          role="group"
          aria-label={t.direction.label}
        >
          <Button
            size="sm"
            variant={direction === "forward" ? "primary" : "ghost"}
            aria-pressed={direction === "forward"}
            onClick={() => onDirectionChange("forward")}
          >
            {t.direction.forward}
          </Button>
          <Button
            size="sm"
            variant={direction === "reverse" ? "primary" : "ghost"}
            aria-pressed={direction === "reverse"}
            onClick={() => onDirectionChange("reverse")}
          >
            {t.direction.reverse}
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
      <div className="mode-grid" aria-label={t.modes.label}>
        <Button
          className="mode-primary"
          icon={<Mascot size={44} />}
          onClick={() => onStartQuiz("test")}
          disabled={!hasWords}
        >
          {dueCount > 0 ? t.modes.review(dueCount) : t.modes.test}
          <ModeHint>
            {dueCount > 0 ? t.modes.reviewHint : t.modes.testHint}
          </ModeHint>
        </Button>
        <Button
          variant="secondary"
          icon={<Layers size={18} />}
          onClick={onStartFlashcards}
          disabled={!hasWords}
        >
          {t.modes.flashcards}
          <ModeHint>{t.modes.flashcardsHint}</ModeHint>
        </Button>
        {choiceOnly ? null : (
          <Button
            variant="secondary"
            icon={<Brain size={18} />}
            onClick={() => onStartQuiz("written")}
            disabled={!hasWords}
          >
            {t.modes.written}
            <ModeHint>{t.modes.writtenHint}</ModeHint>
          </Button>
        )}
        <Button
          variant="secondary"
          icon={<ListChecks size={18} />}
          onClick={() => onStartQuiz("choice")}
          disabled={!hasChoiceSet}
        >
          {t.modes.choice}
          <ModeHint>{t.modes.choiceHint}</ModeHint>
        </Button>
        {/* A question list has no typed question at all: « Test mixte » would
            be « Choix multiple » again, announced as « Écrit et choix ». */}
        {list.termFirst ? null : (
          <Button
            variant="secondary"
            icon={<Shuffle size={18} />}
            onClick={() => onStartQuiz("mixed")}
            disabled={!hasChoiceSet}
          >
            {t.modes.mixed}
            <ModeHint>{t.modes.mixedHint}</ModeHint>
          </Button>
        )}
        <Button
          variant="secondary"
          icon={<BookOpen size={18} />}
          onClick={() => onStartQuiz("full-review")}
          disabled={!hasWords}
        >
          {t.modes.fullReview}
          <ModeHint>{t.modes.fullReviewHint}</ModeHint>
        </Button>
        {examInfo ? (
          <Button
            variant="secondary"
            icon={<Timer size={18} />}
            onClick={() => onStartQuiz("exam")}
            disabled={!hasWords}
          >
            {t.modes.exam}
            <ModeHint>{t.modes.examHint}</ModeHint>
          </Button>
        ) : null}
      </div>

      {/* A disabled button with no explanation is just inert, and a tooltip
          would not help: browsers do not reliably show `title` on disabled
          elements. */}
      {hasWords && !hasChoiceSet ? (
        <p className="muted">{t.needFourAnswers}</p>
      ) : null}

      {/* Nothing used to say what these modes do, which is the first thing a
          newcomer asks. Collapsed by default so it costs no room, and a native
          <details> needs no JavaScript and is keyboard-accessible. */}
      <details className="mode-help">
        <summary>{t.help.summary}</summary>
        <dl>
          <dt>{dueCount > 0 ? t.help.reviewTerm : t.modes.test}</dt>
          <dd>{t.help.review}</dd>
          <dt>{t.modes.flashcards}</dt>
          <dd>{t.help.flashcards}</dd>
          {choiceOnly ? null : (
            <>
              <dt>{t.modes.written}</dt>
              <dd>
                {t.help.written({
                  authored: hasRestatements ? authoredKind : null,
                  markedUp: hasMarkedUpCards
                })}
              </dd>
            </>
          )}
          <dt>{t.modes.choice}</dt>
          <dd>{t.help.choice}</dd>
          {list.termFirst ? null : (
            <>
              <dt>{t.modes.mixed}</dt>
              <dd>
                {t.help.mixed({
                  choiceOnly,
                  authored: choiceOnly || hasRestatements ? authoredKind : null
                })}
              </dd>
            </>
          )}
          <dt>{t.modes.fullReview}</dt>
          <dd>{t.help.fullReview}</dd>
          {examInfo ? (
            <>
              <dt>{t.modes.exam}</dt>
              <dd>{t.help.exam(examInfo.seriesLength, examInfo.secondsPerQuestion)}</dd>
            </>
          ) : null}
        </dl>
        {list.termFirst ? null : choiceOnly ? (
          <p className="muted">{t.help.restatementNote}</p>
        ) : (
          <p className="muted">{t.help.directionNote}</p>
        )}
      </details>

      <TestHistory
        entries={list.testHistory}
        items={list.items}
        questionFirst={list.termFirst}
        onReview={onReviewTest}
      />

      <section className="word-section" aria-labelledby="words-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{t.words.eyebrow}</p>
            <h2 id="words-heading">{t.words.title}</h2>
          </div>
          <NiqqudToggle items={list.items} />
          {canEdit ? (
            <Button size="sm" icon={<Plus size={17} />} onClick={onAddWord}>
              {t.words.add}
            </Button>
          ) : null}
        </div>

        {list.items.length ? (
          <>
            <input
              type="search"
              dir={fieldDirOf(query)}
              aria-label={t.words.search}
              placeholder={t.words.search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div
              className="inline-actions"
              role="group"
              aria-label={t.words.filterLabel}
            >
              {STATUS_FILTER_VALUES.map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={statusFilter === value ? "primary" : "ghost"}
                  aria-pressed={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                >
                  {t.words.filters[value]}
                </Button>
              ))}
            </div>
            {isFiltering ? (
              <p className="muted">
                {t.words.shown(visibleItems.length, list.items.length)}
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
                            <strong dir={dirOf(first(item))}>
                              <RichText text={first(item)} />
                            </strong>
                            {speakButton(first(item), speechLangOf(list, first(item), speechLangs.word))}
                          </div>
                          <div className="word-side">
                            <span dir={dirOf(second(item))}>
                              <RichText text={second(item)} />
                            </span>
                            {speakButton(second(item), speechLangOf(list, second(item), speechLangs.translation))}
                          </div>
                        </div>
                        {item.note ? (
                          <p className="muted word-note" dir={dirOf(item.note)}>
                            <RichText text={item.note} />
                          </p>
                        ) : null}
                        {item.example ? (
                          <p className="muted word-note word-example" dir={dirOf(item.example)}>
                            <RichText text={item.example} />
                          </p>
                        ) : null}
                        {item.tags?.length ? (
                          <div className="tag-chips">
                            {item.tags.map((tag) => (
                              <span className="tag-chip" key={tag} dir="auto">
                                {tagLabel(tag, messages)}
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
                              label={t.words.edit(plainText(item.word, messages))}
                              onClick={() => onEditWord(item)}
                            >
                              <Pencil size={16} />
                            </IconButton>
                            <IconButton
                              label={t.words.delete(plainText(item.word, messages))}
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
                      {t.words.add}
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="empty-state">
                <Search size={28} />
                <h3>{t.words.noMatch}</h3>
                <p className="muted">{t.words.noMatchHint}</p>
                <Button variant="secondary" onClick={clearFilters}>
                  {t.words.clearFilters}
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="empty-state">
            <BookOpen size={28} />
            <h3>{t.words.emptyTitle}</h3>
            {canEdit ? (
              <>
                <p className="muted">{t.words.emptyHint}</p>
                <Button icon={<Plus size={18} />} onClick={onAddWord}>
                  {t.words.add}
                </Button>
              </>
            ) : (
              <p className="muted">{t.words.emptyCurated}</p>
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
  const t = useMessages().listDetail;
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
        <small>{t.ringTotal(progress.total)}</small>
      </span>
    </div>
  );
}
