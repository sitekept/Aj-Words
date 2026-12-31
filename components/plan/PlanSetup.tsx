"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Modal, cx } from "@/components/ui";
import { defaultPlanSubject } from "@/lib/daily-view";
import {
  DEFAULT_PLAN_MINUTES,
  MAX_PLAN_DAYS,
  PLAN_MINUTES,
  addDays,
  buildPlan,
  validatePlan,
  type LocalDay,
  type PlanError,
  type PlanMinutes,
  type PlanSettings
} from "@/lib/exam-plan";
import { useMessages } from "@/lib/i18n/context";
import { subjectLabel, type StudySubject, type SubjectId } from "@/lib/study-subject";
import { useCardDir } from "@/lib/useCardDir";
import styles from "./plan.module.css";

interface PlanSetupProps {
  today: LocalDay;
  /** Every subject the student can open. */
  subjects: readonly StudySubject[];
  /** The subject of the day: where a new plan starts from. */
  studied: SubjectId | null;
  /** The plan being changed, null for a new one. */
  previous: PlanSettings | null;
  /** « Préparer un autre examen »: the last one's habits, without its date. */
  another: boolean;
  /** Null removes the plan. False: the storage refused it. */
  onSave: (settings: PlanSettings | null) => boolean;
  onClose: () => void;
}

/** The form's fields in order, to send the focus to the first mistake. */
const FIELD_ORDER = ["subject", "date", "minutes", "lists"] as const;
type Field = (typeof FIELD_ORDER)[number];
const fieldOf = (error: PlanError): Field =>
  error === "date-past" || error === "date-far" ? "date" : error;

/**
 * The exam plan's form: subject, date, minutes a day, and the lists behind a
 * closed line. Only the date has no default — it is never guessed.
 */
export function PlanSetup({
  today,
  subjects,
  studied,
  previous,
  another,
  onSave,
  onClose
}: PlanSetupProps) {
  const messages = useMessages();
  const t = messages.plan.setup;
  const dirOf = useCardDir();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);

  // A plan about a subject hidden here (YAEL in Hebrew) starts from another.
  const kept = previous && subjects.some((entry) => entry.id === previous.subject) ? previous : null;
  const [subjectId, setSubjectId] = useState<SubjectId | null>(
    () => (another ? null : kept?.subject) ?? defaultPlanSubject(subjects, studied)
  );
  const [date, setDate] = useState(another ? "" : kept?.date ?? "");
  const [minutes, setMinutes] = useState<PlanMinutes>(kept?.minutes ?? DEFAULT_PLAN_MINUTES);
  const [excluded, setExcluded] = useState<string[]>(kept?.excluded ?? []);
  const [errors, setErrors] = useState<PlanError[]>([]);
  const [listsOpen, setListsOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notSaved, setNotSaved] = useState(false);

  const subject = subjects.find((entry) => entry.id === subjectId) ?? null;
  const lists = useMemo(() => subject?.lists ?? [], [subject]);
  // A plan already without a date may stay so; a new one asks for it.
  const dateOptional = Boolean(kept && !kept.date && !another);

  const check = () =>
    validatePlan(
      { subject: subjectId, date: date || (dateOptional ? null : ""), minutes, excluded },
      { today, visibleLists: lists, previous: another ? null : previous }
    );

  const draft = check();
  const plan = draft.ok ? buildPlan({ settings: draft.settings, visibleLists: lists, today }) : null;
  const pace =
    plan?.phase !== "running"
      ? null
      : plan.reduced
        ? messages.plan.reduced(plan.planned)
        : plan.perDay && plan.unseen
          ? t.pace(plan.perDay)
          : t.paceReview;

  const errorOf = (field: Field) => errors.find((error) => fieldOf(error) === field);
  const errorId = (field: Field) => (errorOf(field) ? `${id}-${field}-error` : undefined);
  const forget = (field: Field) =>
    setErrors((current) => current.filter((error) => fieldOf(error) !== field));
  const renderError = (field: Field) => {
    const error = errorOf(field);
    return error ? (
      <small id={errorId(field)} className="field-error">
        {t.errors[error]}
      </small>
    ) : null;
  };

  // After the render that shows the mistakes, to the first field that has one.
  const firstWrong = FIELD_ORDER.find((field) => errorOf(field));
  const [attempts, setAttempts] = useState(0);
  useEffect(() => {
    if (attempts && firstWrong) {
      formRef.current?.querySelector<HTMLElement>(`[data-field="${firstWrong}"]`)?.focus();
    }
    // Once per press, not while the student corrects the fields one by one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempts]);

  const save = (settings: PlanSettings | null) => {
    if (onSave(settings) || !settings) {
      onClose();
    } else {
      setNotSaved(true);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.ok) {
      save(draft.settings);
      return;
    }
    setErrors(draft.errors);
    if (draft.errors.includes("lists")) {
      setListsOpen(true);
    }
    setAttempts((count) => count + 1);
  };

  const ticked = lists.filter((list) => !excluded.includes(list.id)).length;
  const editing = Boolean(previous) && !another;

  return (
    <Modal
      open
      title={t.title}
      onClose={onClose}
      footer={
        removing ? (
          <div className={styles.confirm}>
            <p id={`${id}-remove`}>{t.removeConfirm}</p>
            <div className={styles.confirmActions}>
              <Button variant="ghost" autoFocus onClick={() => setRemoving(false)}>
                {t.removeNo}
              </Button>
              <Button
                variant="danger"
                aria-describedby={`${id}-remove`}
                onClick={() => save(null)}
              >
                {t.removeYes}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              {t.cancel}
            </Button>
            <Button type="submit" form={`${id}-form`}>
              {editing ? t.save : t.create}
            </Button>
          </>
        )
      }
    >
      <form
        id={`${id}-form`}
        ref={formRef}
        className={styles.form}
        noValidate
        onSubmit={submit}
      >
        <label className="field" htmlFor={`${id}-subject`}>
          <span>{t.subject}</span>
          <select
            id={`${id}-subject`}
            data-field="subject"
            value={subjectId ?? ""}
            aria-invalid={Boolean(errorOf("subject"))}
            aria-describedby={errorId("subject")}
            onChange={(event) => {
              const next = subjects.find((entry) => entry.id === event.target.value);
              setSubjectId(next?.id ?? null);
              // Another subject has other lists: all ticked again.
              setExcluded(next && next.id === kept?.subject ? kept.excluded : []);
              forget("subject");
              forget("lists");
            }}
          >
            {subject ? null : (
              <option value="" disabled>
                {t.subjectPlaceholder}
              </option>
            )}
            {subjects.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {subjectLabel(entry, messages)}
              </option>
            ))}
          </select>
          {renderError("subject")}
        </label>

        <label className="field" htmlFor={`${id}-date`}>
          <span>{t.date}</span>
          <input
            id={`${id}-date`}
            data-field="date"
            className={styles.date}
            type="date"
            min={today}
            max={addDays(today, MAX_PLAN_DAYS)}
            value={date}
            aria-invalid={Boolean(errorOf("date"))}
            aria-describedby={errorId("date")}
            onChange={(event) => {
              setDate(event.target.value);
              forget("date");
            }}
          />
          {renderError("date")}
        </label>

        <fieldset className={styles.minutes}>
          <legend>{t.minutes}</legend>
          <div>
            {PLAN_MINUTES.map((option, index) => (
              <label key={option}>
                <input
                  type="radio"
                  name={`${id}-minutes`}
                  data-field={index ? undefined : "minutes"}
                  checked={minutes === option}
                  onChange={() => setMinutes(option)}
                />
                <span>{t.minutesOption(option)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {lists.length > 1 ? (
          <details
            className={styles.lists}
            open={listsOpen}
            onToggle={(event) => setListsOpen(event.currentTarget.open)}
          >
            <summary>
              <span>{t.lists}</span>
              <span className={styles.listsCount}>{t.listsTicked(ticked, lists.length)}</span>
              <ChevronDown size={20} className={styles.chevron} aria-hidden="true" />
            </summary>
            {renderError("lists")}
            <ul>
              {lists.map((list, index) => (
                <li key={list.id}>
                  <label>
                    <input
                      type="checkbox"
                      data-field={index ? undefined : "lists"}
                      aria-describedby={errorId("lists")}
                      checked={!excluded.includes(list.id)}
                      onChange={(event) => {
                        const { checked } = event.target;
                        setExcluded((current) =>
                          checked
                            ? current.filter((entry) => entry !== list.id)
                            : [...current, list.id]
                        );
                        forget("lists");
                      }}
                    />
                    <span dir={dirOf(list.title)}>{list.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <p className={cx(styles.pace, !pace && styles.paceEmpty)} aria-live="polite">
          {pace}
        </p>

        {notSaved ? (
          <p className="field-error" role="alert">
            {t.notSaved}
          </p>
        ) : null}

        {editing && !removing ? (
          <Button
            variant="ghost"
            size="sm"
            className={styles.remove}
            onClick={() => setRemoving(true)}
          >
            {t.remove}
          </Button>
        ) : null}
      </form>
    </Modal>
  );
}
