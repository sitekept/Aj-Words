"use client";

// What the offer and the setting share: the choice of the hour and the way to
// add Mila to an iPhone's home screen.

import { useId, type ReactNode } from "react";
import { Share } from "lucide-react";
import { TaggedText } from "@/components/TaggedText";
import { useMessages } from "@/lib/i18n/context";
import { REMINDER_HOURS, isSafari } from "@/lib/reminders";
import styles from "./reminders.module.css";

export function HourField({
  hour,
  disabled,
  onChange
}: {
  hour: number;
  disabled?: boolean;
  onChange: (hour: number) => void;
}) {
  const t = useMessages().reminders;
  const id = useId();

  return (
    <div className={styles.hour}>
      <label htmlFor={id}>{t.hourLabel}</label>
      <select
        id={id}
        className={styles.select}
        value={hour}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {REMINDER_HOURS.map((option) => (
          <option key={option} value={option}>
            {t.hour(option)}
          </option>
        ))}
      </select>
    </div>
  );
}

const bold = (text: ReactNode) => <strong>{text}</strong>;
const shareIcon = () => <Share size={16} aria-hidden="true" className={styles.shareIcon} />;

/** The steps of « Ajouter l'app sur ton téléphone »; rendered in a browser only. */
export function InstallSteps() {
  const messages = useMessages();
  const t = messages.reminders.install;
  const { safari } = messages.installGuide;

  return (
    <>
      <p>{t.body}</p>
      <ol className={styles.steps} aria-label={t.stepsLabel}>
        {isSafari(navigator.userAgent) ? null : (
          <li>
            <TaggedText text={safari.open} tags={{ 1: bold }} />
          </li>
        )}
        <li>
          <TaggedText text={safari.share} tags={{ 1: bold, 2: shareIcon, 3: bold }} />
        </li>
        <li>
          <TaggedText text={safari.home} tags={{ 1: bold }} />
        </li>
        <li>
          <TaggedText text={safari.add} tags={{ 1: bold }} />
        </li>
      </ol>
      <p>{t.next}</p>
    </>
  );
}
