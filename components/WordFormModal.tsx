"use client";

import { FormEvent, useEffect, useState } from "react";
import { Save } from "lucide-react";
import type { VocabularyItem } from "@/types/vocabulary";
import type { WordInput } from "@/lib/useVocabularyStore";
import { Button, Modal, TextField } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";

interface WordFormModalProps {
  open: boolean;
  item?: VocabularyItem | null;
  onClose: () => void;
  onSubmit: (input: WordInput) => void;
}

// Comma-separated inputs live at the modal boundary; the store works with
// string arrays. Blank input yields [] which clears the field on save.
const splitCommaList = (value: string) =>
  value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

const joinCommaList = (values: string[] | undefined) =>
  values?.join(", ") ?? "";

export function WordFormModal({
  open,
  item,
  onClose,
  onSubmit
}: WordFormModalProps) {
  const messages = useMessages();
  const [word, setWord] = useState("");
  const [translation, setTranslation] = useState("");
  const [note, setNote] = useState("");
  const [example, setExample] = useState("");
  const [altAnswersText, setAltAnswersText] = useState("");
  const [tagsText, setTagsText] = useState("");

  useEffect(() => {
    if (open) {
      setWord(item?.word ?? "");
      setTranslation(item?.translation ?? "");
      setNote(item?.note ?? "");
      setExample(item?.example ?? "");
      setAltAnswersText(joinCommaList(item?.altAnswers));
      setTagsText(joinCommaList(item?.tags));
    }
  }, [item, open]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (!word.trim() || !translation.trim()) {
      return;
    }

    onSubmit({
      word,
      translation,
      note,
      example,
      altAnswers: splitCommaList(altAnswersText),
      tags: splitCommaList(tagsText)
    });
  };

  return (
    <Modal
      open={open}
      title={item ? messages.wordForm.editTitle : messages.wordForm.addTitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {messages.wordForm.cancel}
          </Button>
          <Button form="word-form" type="submit" icon={<Save size={18} />}>
            {messages.wordForm.save}
          </Button>
        </>
      }
    >
      <form id="word-form" className="form-stack" onSubmit={handleSubmit}>
        <TextField
          id="word"
          label={messages.wordForm.wordLabel}
          value={word}
          required
          placeholder={messages.wordForm.wordPlaceholder}
          onChange={setWord}
        />
        <TextField
          id="translation"
          label={messages.wordForm.translationLabel}
          value={translation}
          required
          placeholder={messages.wordForm.translationPlaceholder}
          onChange={setTranslation}
        />
        <TextField
          id="word-note"
          label={messages.wordForm.noteLabel}
          value={note}
          placeholder={messages.wordForm.notePlaceholder}
          onChange={setNote}
        />
        <TextField
          id="word-example"
          label={messages.wordForm.exampleLabel}
          value={example}
          placeholder={messages.wordForm.examplePlaceholder}
          onChange={setExample}
        />
        <TextField
          id="word-alt-answers"
          label={messages.wordForm.altAnswersLabel}
          value={altAnswersText}
          placeholder={messages.wordForm.altAnswersPlaceholder}
          hint={messages.wordForm.altAnswersHint}
          onChange={setAltAnswersText}
        />
        <TextField
          id="word-tags"
          label={messages.wordForm.tagsLabel}
          value={tagsText}
          placeholder={messages.wordForm.tagsPlaceholder}
          hint={messages.wordForm.tagsHint}
          onChange={setTagsText}
        />
      </form>
    </Modal>
  );
}
