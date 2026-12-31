"use client";

// The two charts of /tableau: a day-by-day curve and a ranking in bars. One
// series each, in the brand's colour (checked on the light and the dark
// surface), so neither needs a legend.

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode
} from "react";
import { axisTop, showDay, showNumber } from "@/lib/dashboard/show";
import type { DayValue } from "@/lib/dashboard/overview";
import styles from "./tableau.module.css";

const HEIGHT = 168;
const TOP = 14;
const BOTTOM = 26;
const LEFT = 34;
const RIGHT = 10;

interface DayChartProps {
  title: string;
  /** What is counted, for the tooltip and the table: « 3 élèves ». */
  unit: (value: number) => string;
  points: DayValue[];
}

export function DayChart({ title, unit, points }: DayChartProps) {
  const titleId = useId();
  const plotRef = useRef<HTMLDivElement>(null);
  // Drawn at its real size, so the text stays readable on a phone.
  const [width, setWidth] = useState(320);
  const [selected, setSelected] = useState<number | null>(null);

  useLayoutEffect(() => {
    const plot = plotRef.current;
    if (!plot) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(220, Math.round(entry.contentRect.width)));
    });
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);

  const last = points.length - 1;
  const top = axisTop(Math.max(0, ...points.map(({ value }) => value)));
  const x = (index: number) => LEFT + (index * (width - LEFT - RIGHT)) / Math.max(1, last);
  const y = (value: number) => TOP + (1 - value / top) * (HEIGHT - TOP - BOTTOM);
  const line = points.map(({ value }, index) => `${index === 0 ? "M" : "L"}${x(index)} ${y(value)}`);
  const area = `${line.join("")}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`;
  const labelled = [...new Set([0, Math.floor(last / 2), last])];
  const total = points.reduce((sum, { value }) => sum + value, 0);

  const nearest = (event: PointerEvent<HTMLDivElement>) => {
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const step = (width - LEFT - RIGHT) / Math.max(1, last);
    setSelected(Math.min(last, Math.max(0, Math.round((left - LEFT) / step))));
  };
  const move = (event: KeyboardEvent) => {
    const by = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (by !== 0) {
      event.preventDefault();
      setSelected((current) => Math.min(last, Math.max(0, (current ?? last) + by)));
    } else if (event.key === "Escape") {
      setSelected(null);
    }
  };

  const point = selected === null ? undefined : points[selected];

  return (
    <figure className={styles.card} aria-labelledby={titleId}>
      <figcaption id={titleId} className={styles.cardTitle}>
        {title}
      </figcaption>
      <div
        ref={plotRef}
        className={styles.plot}
        tabIndex={0}
        role="group"
        aria-label={`${title}. Flèches gauche et droite pour lire chaque jour.`}
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={(event) => event.pointerType === "mouse" && setSelected(null)}
        onFocus={() => setSelected((current) => current ?? last)}
        onBlur={() => setSelected(null)}
        onKeyDown={move}
      >
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
          {[0, top / 2, top].map((tick) => (
            <g key={tick}>
              <line className={styles.grid} x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
              <text className={styles.tick} x={LEFT - 8} y={y(tick) + 4} textAnchor="end">
                {showNumber(tick)}
              </text>
            </g>
          ))}
          {labelled.map((index) => (
            <text
              key={index}
              className={styles.tick}
              x={x(index)}
              y={HEIGHT - 6}
              textAnchor={index === 0 ? "start" : index === last ? "end" : "middle"}
            >
              {showDay(points[index].day)}
            </text>
          ))}
          {total > 0 ? (
            <>
              <path className={styles.area} d={area} />
              <path className={styles.line} d={line.join("")} />
            </>
          ) : null}
          {point && selected !== null ? (
            <line className={styles.crosshair} x1={x(selected)} x2={x(selected)} y1={TOP} y2={y(0)} />
          ) : null}
          {total > 0 ? (
            <circle
              className={styles.dot}
              cx={x(selected ?? last)}
              cy={y((point ?? points[last]).value)}
              r={5}
            />
          ) : null}
        </svg>
        {point && selected !== null ? (
          <p
            className={styles.tooltip}
            role="status"
            style={
              x(selected) > width / 2
                ? { right: width - x(selected) + 10 }
                : { left: x(selected) + 10 }
            }
          >
            <strong>{unit(point.value)}</strong> {showDay(point.day)}
          </p>
        ) : null}
        {total === 0 ? <p className={styles.plotEmpty}>Pas encore de données</p> : null}
      </div>
      <details className={styles.table}>
        <summary>Voir les chiffres</summary>
        <table>
          <tbody>
            {points.map(({ day, value }) => (
              <tr key={day}>
                <th scope="row">{showDay(day)}</th>
                <td>{unit(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export interface BarItem {
  key: string;
  label: ReactNode;
  value: number;
  note?: string;
}

/** A ranking: every value is written, the bar only helps to compare. */
export function Bars({ title, items }: { title: string; items: BarItem[] }) {
  const largest = Math.max(1, ...items.map(({ value }) => value));

  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>{title}</h3>
      {items.length === 0 ? (
        <p className={styles.quiet}>Pas encore de données</p>
      ) : (
        <ol className={styles.bars}>
          {items.map(({ key, label, value, note }) => (
            <li key={key}>
              <span className={styles.barLabel}>
                <bdi dir="ltr">{label}</bdi>
                {note ? <small>{note}</small> : null}
              </span>
              <span className={styles.barValue}>{showNumber(value)}</span>
              <span className={styles.barTrack} aria-hidden="true">
                <span className={styles.bar} style={{ width: `${(100 * value) / largest}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
