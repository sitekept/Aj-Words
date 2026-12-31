"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton, cx } from "@/components/ui";
import { addDays, type LocalDay } from "@/lib/exam-plan";
import { uiLocale } from "@/lib/formatting";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { addMonths, clampDay, monthOf, monthWeeks, shiftMonth, weekdayOf } from "@/lib/month-grid";
import { arrowKeyStep } from "@/lib/text-direction";
import styles from "./day-picker.module.css";

interface DayPickerProps {
  label: string;
  /** "" while nothing is chosen. */
  value: LocalDay | "";
  today: LocalDay;
  min: LocalDay;
  max: LocalDay;
  invalid: boolean;
  describedBy?: string;
  error: ReactNode;
  onChange: (day: LocalDay) => void;
}

/**
 * A date field with Mila's own calendar, opened in the form itself: the
 * browser's cannot be styled and looks different on every phone.
 */
export function DayPicker({
  label,
  value,
  today,
  min,
  max,
  invalid,
  describedBy,
  error,
  onChange
}: DayPickerProps) {
  const t = useMessages().plan.calendar;
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  /** The day the arrow keys are on; its month is the one shown. */
  const [cursor, setCursor] = useState<LocalDay>(() => clampDay(value || today, min, max));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** The next render moves the focus to the cursor (keyboard, opening). */
  const follows = useRef(false);

  const month = monthOf(cursor);
  // The week opens on Monday in French, on Sunday in Hebrew.
  const firstWeekday = locale === "he" ? 0 : 1;
  const weeks = monthWeeks(month, firstWeekday);

  const format = (day: LocalDay, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(uiLocale(locale), { ...options, timeZone: "UTC" }).format(
      new Date(`${day}T00:00:00Z`)
    );
  const fullDate = (day: LocalDay) =>
    format(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  useEffect(() => {
    if (open && follows.current) {
      follows.current = false;
      panelRef.current?.querySelector<HTMLElement>('[tabindex="0"][data-day]')?.focus({
        preventScroll: true
      });
      panelRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open, cursor]);

  const toggle = () => {
    if (!open) {
      setCursor(clampDay(value || today, min, max));
      follows.current = true;
    }
    setOpen(!open);
  };

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      // The calendar only, not the whole form.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (!(event.target as HTMLElement).dataset.day) {
      return;
    }
    const column = (weekdayOf(cursor) - firstWeekday + 7) % 7;
    const next =
      event.key === "ArrowUp"
        ? addDays(cursor, -7)
        : event.key === "ArrowDown"
          ? addDays(cursor, 7)
          : event.key === "ArrowLeft" || event.key === "ArrowRight"
            ? addDays(cursor, arrowKeyStep(event.key, locale === "he"))
            : event.key === "Home"
              ? addDays(cursor, -column)
              : event.key === "End"
                ? addDays(cursor, 6 - column)
                : event.key === "PageUp"
                  ? shiftMonth(cursor, -1)
                  : event.key === "PageDown"
                    ? shiftMonth(cursor, 1)
                    : null;
    if (next) {
      event.preventDefault();
      follows.current = true;
      setCursor(clampDay(next, min, max));
    }
  };

  const turn = (count: number) => setCursor(clampDay(shiftMonth(cursor, count), min, max));

  return (
    <div className={styles.field}>
      <span id={`${id}-label`} className={styles.label}>
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        id={`${id}-value`}
        data-field="date"
        data-value={value}
        className={cx(styles.trigger, !value && styles.empty, invalid && styles.invalid)}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={describedBy}
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={toggle}
      >
        <CalendarDays size={20} aria-hidden="true" />
        {value ? fullDate(value) : t.choose}
      </button>
      {error}

      {open ? (
        <div
          ref={panelRef}
          id={`${id}-panel`}
          className={styles.panel}
          role="group"
          aria-labelledby={`${id}-label`}
          onKeyDown={onKeyDown}
        >
          <div className={styles.head}>
            <IconButton
              label={t.previous}
              disabled={addMonths(month, -1) < monthOf(min)}
              onClick={() => turn(-1)}
            >
              <ChevronLeft size={20} className="icon-mirror" />
            </IconButton>
            <p id={`${id}-month`} aria-live="polite">
              {format(`${month}-01`, { month: "long", year: "numeric" })}
            </p>
            <IconButton
              label={t.next}
              disabled={addMonths(month, 1) > monthOf(max)}
              onClick={() => turn(1)}
            >
              <ChevronRight size={20} className="icon-mirror" />
            </IconButton>
          </div>
          <table className={styles.grid} role="grid" aria-labelledby={`${id}-month`}>
            <thead>
              <tr>
                {Array.from({ length: 7 }, (_, index) => {
                  // 3 January 2027 is a Sunday.
                  const day = addDays("2027-01-03", firstWeekday + index);
                  return (
                    <th key={index} scope="col" abbr={format(day, { weekday: "long" })}>
                      {format(day, { weekday: "narrow" })}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week, row) => (
                <tr key={row}>
                  {week.map((day, index) =>
                    day ? (
                      <td key={index} role="gridcell" aria-selected={day === value}>
                        <button
                          type="button"
                          data-day={day}
                          className={cx(
                            styles.day,
                            day === value && styles.chosen,
                            day === today && styles.today
                          )}
                          tabIndex={day === cursor ? 0 : -1}
                          disabled={day < min || day > max}
                          aria-label={fullDate(day)}
                          aria-current={day === today ? "date" : undefined}
                          onClick={() => {
                            onChange(day);
                            close();
                          }}
                        >
                          {Number(day.slice(8))}
                        </button>
                      </td>
                    ) : (
                      <td key={index} role="gridcell" />
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
