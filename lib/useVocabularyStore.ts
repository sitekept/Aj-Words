"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  absorbEntries,
  absorbProgress,
  ACCOUNT_OWNER_KEY,
  addHistoryEntry,
  applyFlashcardAssessmentToItems,
  applyAttemptsToItems,
  collectProgress,
  createItem,
  createList,
  createListsTab,
  createLocalCopy,
  createTestHistoryEntry,
  isPublicListId,
  LISTS_STORAGE_KEY,
  removeList,
  replaceItemInList,
  resetListProgress,
  resolveBuiltinContent,
  touchList,
  type ListsSnapshot
} from "@/lib/vocabulary-storage";
import { latestDate, nextStamp, type ListProgressCards } from "@/lib/progress-merge";
import { withoutRetiredItems } from "@/lib/builtin-catalogue";
import { normalizeContentFields } from "@/lib/item-content";
import { normalizeCourse } from "@/lib/courses";
import { RETIRED_BUILTIN_IDS, restoredListId } from "@/lib/retired-lists";
import { messagesFor } from "@/lib/i18n";
import type { Locale } from "@/lib/locale";
import type {
  FlashcardAssessment,
  QuizAttempt,
  QuizMode,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";

export interface ListInput {
  title: string;
  language?: string;
  /** Course of a personal list; empty or absent removes it (lib/courses.ts). */
  course?: string;
  items?: WordInput[];
}

export interface WordInput {
  word: string;
  translation: string;
  note?: string;
  example?: string;
  altAnswers?: string[];
  tags?: string[];
}

export interface ImportListsSummary {
  added: number;
  listIds: string[];
  replaced: number;
  total: number;
}

export interface ListMutationResult {
  copied: boolean;
  listId: string;
}

export interface DeleteListResult {
  deleted: boolean;
  isPublicList: boolean;
}

// One-shot per app lifetime: ask the browser to protect localStorage from
// eviction. Entirely silent when unsupported or denied.
let persistentStorageRequested = false;

/**
 * `list` with `course` set from the form's raw value, or the key removed when
 * it is empty — never `course: undefined`, so a list without a course keeps
 * the shape it had before the field existed.
 */
const withCourse = <T extends WordList>(list: T, rawCourse: string | undefined): T => {
  const course = normalizeCourse(rawCourse);
  const next = { ...list };
  if (course) {
    next.course = course;
  } else {
    delete next.course;
  }
  return next;
};

const requestPersistentStorage = () => {
  if (
    persistentStorageRequested ||
    typeof navigator === "undefined" ||
    !navigator.storage?.persist
  ) {
    return;
  }

  persistentStorageRequested = true;
  navigator.storage
    .persisted()
    .then((persisted) => (persisted ? undefined : navigator.storage.persist()))
    .catch(() => undefined);
};

/**
 * The lists in memory and the language their bundled lists are read in. One
 * state, never two: the lists and the baseline they are saved against
 * (`saveLists(lists, locale)`) can then never be in different languages, in
 * any render or any save.
 */
interface StoreState extends ListsSnapshot {
  locale: Locale | null;
}

/** `current` with what storage holds merged in; the same object if nothing. */
const absorb = (current: StoreState, incoming: unknown): StoreState => {
  if (!current.locale) {
    return current;
  }
  const next = absorbEntries(current, incoming, current.locale);
  return next === current ? current : { ...current, ...next };
};

/**
 * `locale`: the app's language (lib/locale.ts), null until it is known. The
 * lists are not loaded before: the language screen comes first, and the
 * bundled lists' content depends on the language. A later change of language
 * re-reads the bundled lists in memory (`resolveBuiltinContent`): progress and
 * test history kept, local lists untouched, no reload; the save that follows
 * diffs against the new language's baseline.
 *
 * Several tabs may be open: each save first merges with what another tab has
 * stored meanwhile (`createListsTab`), and what another tab stores is taken in
 * as it comes (`storage` event). If the device changes hands
 * (`ACCOUNT_OWNER_KEY`), this tab writes nothing more and reloads.
 */
export const useVocabularyStore = (locale: Locale | null) => {
  const [state, setState] = useState<StoreState>({ lists: [], deleted: [], locale: null });
  const [hydrated, setHydrated] = useState(false);
  const [tab] = useState(() => createListsTab());
  // Bumped when another tab wrote: a save then checks that nothing of ours is
  // missing from storage, even when their version taught this tab nothing.
  const [foreignWrites, setForeignWrites] = useState(0);
  const [storageError, setStorageError] = useState<string | null>(null);
  const firstPersistSkippedRef = useRef(false);
  // What the app reads: the lists without their retired cards. `state.lists`
  // keeps those, because a save rewrites the stored progress from it.
  const lists = useMemo(() => state.lists.map(withoutRetiredItems), [state.lists]);
  // The language a local copy's title is written in (« (copie locale) »):
  // stored data, written once, never rewritten. A stable object per language.
  const storageMessages = messagesFor(locale);

  // Every mutator below works on the lists only; the language goes along.
  const setLists = useCallback(
    (update: (current: WordList[]) => WordList[]) =>
      setState((current) => ({ ...current, lists: update(current.lists) })),
    []
  );

  useEffect(() => {
    if (!locale || hydrated) {
      return;
    }
    setState({ ...tab.load(locale), locale });
    setHydrated(true);
  }, [locale, hydrated, tab]);

  // The language changed after hydration: re-read the bundled lists now,
  // during this render (React re-renders before committing), so no render
  // shows the lists in one language with the app in the other — and no save
  // can run with the lists and the baseline in different languages either,
  // since both live in `state`.
  if (hydrated && locale && state.locale && state.locale !== locale) {
    setState((current) =>
      current.locale === locale || !current.locale
        ? current
        : { ...current, lists: resolveBuiltinContent(current.lists, locale), locale }
    );
  }

  useEffect(() => {
    if (!hydrated || !state.locale) {
      return;
    }

    // The first post-hydration run only echoes the loaded state back; skip it
    // so saves, backups, and the persistence request follow real mutations.
    if (!firstPersistSkippedRef.current) {
      firstPersistSkippedRef.current = true;
      return;
    }

    const result = tab.save(state, state.locale);

    if (result.status === "owner-changed") {
      window.location.reload();
      return;
    }

    if (result.status === "failed") {
      setStorageError(result.message);
      return;
    }

    setStorageError(null);
    if (result.written) {
      requestPersistentStorage();
    }
    if (result.incoming) {
      // Merged into the state of the moment, not into the one just saved: an
      // answer may have been given in between.
      setState((current) => absorb(current, result.incoming));
    }
  }, [hydrated, state, foreignWrites, tab]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    const onStorage = (event: StorageEvent) => {
      // A null key is localStorage.clear().
      if (
        event.key !== null &&
        event.key !== LISTS_STORAGE_KEY &&
        event.key !== ACCOUNT_OWNER_KEY
      ) {
        return;
      }

      const incoming = tab.readIncoming();
      if (incoming.status === "owner-changed") {
        window.location.reload();
      } else if (incoming.entries) {
        setState((current) => absorb(current, incoming.entries));
        setForeignWrites((count) => count + 1);
      }
    };

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [hydrated, tab]);

  const addList = useCallback((input: ListInput) => {
    const nextList = createList(input);
    setLists((current) => [nextList, ...current]);
    return nextList;
  }, [setLists]);

  const updateList = useCallback((listId: string, input: ListInput): ListMutationResult => {
    const sourceList = lists.find((list) => list.id === listId);

    if (sourceList && isPublicListId(sourceList.id)) {
      const copy = touchList(
        withCourse(
          {
            ...createLocalCopy(sourceList, storageMessages),
            title: input.title.trim(),
            language: input.language?.trim()
          },
          input.course
        )
      );

      setLists((current) => [copy, ...current]);
      return { copied: true, listId: copy.id };
    }

    setLists((current) =>
      current.map((list) =>
        list.id === listId
          ? (() => {
              const nextList = withCourse(
                {
                  ...list,
                  title: input.title.trim(),
                  language: input.language?.trim()
                },
                input.course
              ) as WordList & { description?: string };

              delete nextList.description;
              return touchList(nextList);
            })()
          : list
      )
    );
    return { copied: false, listId };
  }, [lists, setLists, storageMessages]);

  const deleteList = useCallback((listId: string): DeleteListResult => {
    if (isPublicListId(listId)) {
      return { deleted: false, isPublicList: true };
    }

    // Not a plain filter: the list leaves a mark, or another open tab that
    // still holds it would bring it back.
    setState((current) => ({ ...current, ...removeList(current, listId) }));
    return { deleted: true, isPublicList: false };
  }, []);

  const addWord = useCallback((listId: string, input: WordInput) => {
    const nextItem = createItem(input);

    const sourceList = lists.find((list) => list.id === listId);
    if (sourceList && isPublicListId(sourceList.id)) {
      const copy = touchList({
        ...createLocalCopy(sourceList, storageMessages),
        items: [nextItem, ...sourceList.items]
      });

      setLists((current) => [copy, ...current]);
      return { copied: true, item: nextItem, listId: copy.id };
    }

    setLists((current) =>
      current.map((list) =>
        list.id === listId
          ? touchList({
              ...list,
              items: [nextItem, ...list.items]
            })
          : list
      )
    );
    return { copied: false, item: nextItem, listId };
  }, [lists, setLists, storageMessages]);

  const updateWord = useCallback(
    (listId: string, itemId: string, input: WordInput): ListMutationResult => {
      const sourceList = lists.find((list) => list.id === listId);

      // Explicit undefined (rather than omission) clears a field the user
      // blanked; JSON serialization drops the undefined keys on save.
      const content = normalizeContentFields(input);
      const applyInput = (item: VocabularyItem): VocabularyItem => ({
        ...item,
        word: input.word.trim(),
        translation: input.translation.trim(),
        note: content.note,
        example: content.example,
        altAnswers: content.altAnswers,
        tags: content.tags,
        updatedAt: nextStamp(item.updatedAt)
      });

      if (sourceList && isPublicListId(sourceList.id)) {
        const copy = touchList({
          ...createLocalCopy(sourceList, storageMessages),
          items: sourceList.items.map((item) =>
            item.id === itemId ? applyInput(item) : item
          )
        });

        setLists((current) => [copy, ...current]);
        return { copied: true, listId: copy.id };
      }

      setLists((current) =>
        current.map((list) =>
          list.id === listId
            ? touchList({
                ...list,
                items: list.items.map((item) =>
                  item.id === itemId ? applyInput(item) : item
                )
              })
            : list
        )
      );
      return { copied: false, listId };
    },
    [lists, setLists, storageMessages]
  );

  const deleteWord = useCallback((listId: string, itemId: string): ListMutationResult => {
    const sourceList = lists.find((list) => list.id === listId);

    if (sourceList && isPublicListId(sourceList.id)) {
      const copy = touchList({
        ...createLocalCopy(sourceList, storageMessages),
        items: sourceList.items.filter((item) => item.id !== itemId)
      });

      setLists((current) => [copy, ...current]);
      return { copied: true, listId: copy.id };
    }

    setLists((current) =>
      current.map((list) =>
        list.id === listId
          ? touchList({
              ...list,
              items: list.items.filter((item) => item.id !== itemId)
            })
          : list
      )
    );
    return { copied: false, listId };
  }, [lists, setLists, storageMessages]);

  const recordQuizProgress = useCallback((listId: string, attempts: QuizAttempt[]) => {
    setLists((current) =>
      current.map((list) =>
        list.id === listId
          ? touchList({
              ...list,
              items: applyAttemptsToItems(list.items, attempts)
            })
          : list
      )
    );
  }, [setLists]);

  const recordFlashcardProgress = useCallback(
    (listId: string, itemId: string, outcome: FlashcardAssessment) => {
      setLists((current) =>
        current.map((list) =>
          list.id === listId
            ? touchList({
                ...list,
                items: applyFlashcardAssessmentToItems(
                  list.items,
                  itemId,
                  outcome
                )
              })
            : list
        )
      );
    },
    [setLists]
  );

  // Progress-only restore, mirroring recordFlashcardProgress semantics: no
  // copy-on-write fork — the snapshot simply replaces the item in place.
  const undoFlashcardAssessment = useCallback(
    (listId: string, snapshot: VocabularyItem) => {
      setLists((current) =>
        current.map((list) =>
          list.id === listId
            ? touchList({
                ...list,
                items: replaceItemInList(list.items, snapshot)
              })
            : list
        )
      );
    },
    [setLists]
  );

  /**
   * Wipes a list's learning state: item counters, SRS scheduling and the test
   * history, keeping every card's content.
   *
   * Deliberately does NOT fork a local copy of a builtin list. Progress is not
   * content — recordQuizProgress and recordFlashcardProgress don't fork either,
   * they write a compact overlay (see lib/vocabulary-persistence.ts). After
   * a reset that overlay holds blank, freshly dated cards: the dates are what
   * keeps another tab or device from bringing the old progress back.
   */
  const resetProgress = useCallback((listId: string) => {
    setLists((current) =>
      current.map((list) =>
        list.id === listId
          ? resetListProgress(list)
          : list
      )
    );
  }, [setLists]);

  const addTestHistory = useCallback(
    (
      listId: string,
      input: { attempts: QuizAttempt[]; mode: QuizMode; unanswered?: number }
    ) => {
      const nextEntry = createTestHistoryEntry(input);

      setLists((current) =>
        current.map((list) =>
          list.id === listId ? addHistoryEntry(list, nextEntry) : list
        )
      );

      return nextEntry;
    },
    [setLists]
  );

  const importLists = useCallback(
    (incomingLists: WordList[]): ImportListsSummary => {
      const uniqueIncomingLists = Array.from(
        new Map(
          incomingLists
            .map((list) => {
              if (isPublicListId(list.id)) {
                return createLocalCopy(list, storageMessages);
              }

              // A list carrying the id of a retired builtin (the 22 starter
              // lists AJ Words used to bundle) would be dropped by the
              // load-time migration in lib/retired-lists.ts on the very next
              // reload — silent data loss for anyone re-importing an export
              // taken before those lists were removed. Re-id it so it
              // survives, with a DETERMINISTIC id: a random one would make a
              // second import of the same file land as a duplicate instead of
              // replacing the first. The title is kept as-is — unlike a
              // copy-on-write fork there is no original left to tell it apart
              // from, so "(local copy)" would be a lie.
              if (RETIRED_BUILTIN_IDS.has(list.id)) {
                return { ...list, id: restoredListId(list.id) };
              }

              return list;
            })
            .map((list) => [list.id, list])
        ).values()
      );
      const existingIds = new Set(lists.map((list) => list.id));
      const addedLists = uniqueIncomingLists.filter(
        (list) => !existingIds.has(list.id)
      );
      const summary = {
        added: addedLists.length,
        listIds: uniqueIncomingLists.map((list) => list.id),
        replaced: uniqueIncomingLists.length - addedLists.length,
        total: uniqueIncomingLists.length
      };

      setState((current) => {
        const currentById = new Map(current.lists.map((list) => [list.id, list]));
        const deletedById = new Map(current.deleted.map((mark) => [mark.id, mark]));
        // An import replaces the list it names, or brings back one deleted
        // here: it must be the later of the two, or the next merge undoes it.
        const importedById = new Map(
          uniqueIncomingLists.map((list) => {
            const replaced = latestDate(
              currentById.get(list.id)?.updatedAt,
              deletedById.get(list.id)?.deletedAt
            );
            return [
              list.id,
              replaced ? { ...list, updatedAt: nextStamp(replaced, list.updatedAt) } : list
            ];
          })
        );
        const nextExistingLists = current.lists.map(
          (list) => importedById.get(list.id) ?? list
        );
        const nextAddedLists = [...importedById.values()].filter(
          (list) => !currentById.has(list.id)
        );

        return {
          ...current,
          lists: [...nextAddedLists, ...nextExistingLists],
          deleted: current.deleted.filter((mark) => !importedById.has(mark.id))
        };
      });

      return summary;
    },
    [lists, storageMessages]
  );

  // --- For the account sync (lib/account/) --------------------------------

  // From `state.lists`, not from `lists`: retired cards have progress too, and
  // so have the lists this language hides. A list that did not change keeps
  // the same entry object from one render to the next.
  const progress = useMemo<ListProgressCards[]>(
    () => (state.locale ? collectProgress(state.lists, state.locale) : []),
    [state.lists, state.locale]
  );

  /**
   * Merges the progress of another device into the bundled lists, card by
   * card, the most recent state of each winning. Unlike `importLists`, it never
   * creates anything. Does nothing before `hydrated`.
   */
  const mergeProgress = useCallback((overlays: readonly ListProgressCards[]) => {
    setState((current) => {
      if (!current.locale) {
        return current;
      }
      const next = absorbProgress(current, overlays, current.locale);
      return next === current ? current : { ...current, ...next };
    });
  }, []);

  /**
   * To be called by this tab's account code right after it wrote
   * `ACCOUNT_OWNER_KEY` itself while keeping the lists on the device (a first
   * sign-in): otherwise the next save would take it for a change of hands, and
   * reload the page without saving. Any other change of owner must reload.
   */
  const acceptOwner = useCallback(() => tab.acceptOwner(), [tab]);

  const listMap = useMemo(
    () => new Map(lists.map((list) => [list.id, list])),
    [lists]
  );

  return {
    hydrated,
    lists,
    listMap,
    storageError,
    addList,
    updateList,
    deleteList,
    addWord,
    updateWord,
    deleteWord,
    recordQuizProgress,
    recordFlashcardProgress,
    undoFlashcardAssessment,
    resetProgress,
    addTestHistory,
    importLists,
    progress,
    mergeProgress,
    acceptOwner
  };
};
