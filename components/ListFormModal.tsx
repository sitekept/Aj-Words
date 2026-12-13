"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { FilePlus2, Plus, Save } from "lucide-react";
import type { WordList } from "@/types/vocabulary";
import { Button, Modal, TextField } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";
import { parseQuizletTerms } from "@/lib/vocabulary-import";

interface ListFormModalProps {
  open: boolean;
  list?: WordList | null;
  /** Courses already used, offered as the « Cours » field is typed. */
  courses?: readonly string[];
  onClose: () => void;
  onAddWord?: (list: WordList) => void;
  onSubmit: (input: {
    title: string;
    language?: string;
    course?: string;
    items?: Array<{
      word: string;
      translation: string;
    }>;
  }) => void;
}

export function ListFormModal({
  open,
  list,
  courses,
  onClose,
  onAddWord,
  onSubmit
}: ListFormModalProps) {
  const messages = useMessages();
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState("");
  const [course, setCourse] = useState("");
  const [termsInput, setTermsInput] = useState("");
  const importResult = useMemo(() => parseQuizletTerms(termsInput), [termsInput]);
  const hasImportInput = termsInput.trim().length > 0;
  const hasInvalidImportLines = importResult.invalidLineNumbers.length > 0;
  const isCreating = !list;

  useEffect(() => {
    if (open) {
      setTitle(list?.title ?? "");
      setLanguage(list?.language ?? "");
      setCourse(list?.course ?? "");
      setTermsInput("");
    }
  }, [list, open]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || hasInvalidImportLines) {
      return;
    }

    onSubmit({
      title: trimmedTitle,
      language,
      course,
      items: isCreating ? importResult.terms : undefined
    });
  };

  const importSummary = hasInvalidImportLines
    ? messages.listForm.invalidLines(importResult.invalidLineNumbers)
    : messages.listForm.validPairs(importResult.terms.length);

  return (
    <Modal
      open={open}
      title={list ? messages.listForm.editTitle : messages.listForm.createTitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {messages.listForm.cancel}
          </Button>
          <Button form="list-form" type="submit" icon={<Save size={18} />}>
            {messages.listForm.save}
          </Button>
        </>
      }
    >
      <form id="list-form" className="form-stack" onSubmit={handleSubmit}>
        <TextField
          id="list-title"
          label={messages.listForm.titleLabel}
          value={title}
          required
          placeholder={messages.listForm.titlePlaceholder}
          onChange={setTitle}
        />
        <TextField
          id="list-language"
          label={messages.listForm.languageLabel}
          value={language}
          placeholder={messages.listForm.languagePlaceholder}
          onChange={setLanguage}
        />
        {/* Lists without an exam are grouped by course in « Listes
            personnalisées ». Optional: empty leaves the list ungrouped. */}
        <TextField
          id="list-course"
          label={messages.listForm.courseLabel}
          value={course}
          placeholder={messages.listForm.coursePlaceholder}
          hint={messages.listForm.courseHint}
          suggestions={courses}
          onChange={setCourse}
        />
        {isCreating ? (
          <section className="terms-import" aria-labelledby="terms-import-title">
            <div className="terms-import-heading">
              <FilePlus2 size={18} aria-hidden="true" />
              <div>
                <h3 id="terms-import-title">{messages.listForm.terms}</h3>
                <p>{messages.listForm.pasteHelp}</p>
              </div>
            </div>
            <TextField
              id="terms-import"
              label={messages.listForm.pasteLabel}
              value={termsInput}
              multiline
              rows={7}
              placeholder={messages.listForm.pastePlaceholder}
              error={hasInvalidImportLines ? importSummary : undefined}
              hint={!hasInvalidImportLines && hasImportInput ? importSummary : undefined}
              onChange={setTermsInput}
            />
          </section>
        ) : null}
        {list ? (
          <section className="edit-list-words" aria-labelledby="edit-list-words-title">
            <div>
              <p className="eyebrow">{messages.listForm.wordsEyebrow}</p>
              <h3 id="edit-list-words-title">
                {messages.listForm.wordsCount(list.items.length)}
              </h3>
              <p className="muted">{messages.listForm.wordsHelp}</p>
            </div>
            <Button
              variant="secondary"
              icon={<Plus size={18} />}
              onClick={() => onAddWord?.(list)}
            >
              {messages.listForm.addWord}
            </Button>
          </section>
        ) : null}
      </form>
    </Modal>
  );
}
