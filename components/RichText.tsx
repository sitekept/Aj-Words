"use client";

// Renders a card field that may carry inline markup (lib/rich-text.ts):
// `$…$` as KaTeX math, `` `…` `` as code, `[[fig:<name>]]` as a built-in SVG
// drawing (lib/figures.ts), `[[T:…]]` as an accounting T-account (an SVG
// too), everything else as plain text.
//
// A field with no markup renders as the bare string, exactly as before this
// component existed, so ordinary cards (and every e2e selector on them) are
// untouched.
//
// Math is rendered with `katex.render` into a span owned by an effect — never
// through dangerouslySetInnerHTML, which the project does not use (see the CSP
// comment in next.config.ts). The span first holds the TeX source as text, on
// the server and on the first client render alike, so hydration always
// matches; the effect then swaps in KaTeX's HTML + MathML (the MathML is what
// screen readers read). A math span is keyed on its TeX, so a new formula
// mounts a new span rather than having React reconcile children KaTeX replaced.

import "katex/dist/katex.min.css";
import katex from "katex";
import { Fragment, useEffect, useRef } from "react";
import { figureAlt, figureGeometry, plotGeometry } from "@/lib/figures";
import { useMessages } from "@/lib/i18n/context";
import { useNiqqudText } from "@/lib/niqqud-context";
import { parseRichText, parseTAccount, plainText, tAccountAlt } from "@/lib/rich-text";

function MathSegment({ tex }: { tex: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    katex.render(tex, element, {
      displayMode: false,
      output: "htmlAndMathml",
      // A malformed formula shows its source in the error colour instead of
      // breaking the card.
      throwOnError: false,
      // Accented French inside \text{} is fine for KaTeX; no console noise.
      strict: "ignore"
    });
  }, [tex]);

  return (
    <span ref={ref} className="rich-math" dir="ltr">
      {tex}
    </span>
  );
}

// Drawing box (SVG user units): the curve sits on an axis near the bottom,
// with room above it for the measure labels.
const WIDTH = 160;
const HEIGHT = 92;
const LEFT = 8;
const RIGHT = 152;
const AXIS = 80;
const TOP = 24;

// A plot keeps room on the right for the curve labels.
const PLOT_RIGHT = 132;

function PlotSegment({ name }: { name: string }) {
  const messages = useMessages();
  const plot = plotGeometry(name);
  if (!plot) {
    return null;
  }
  const x = (value: number) => LEFT + 6 + value * (PLOT_RIGHT - LEFT - 6);
  const y = (value: number) => AXIS - value * (AXIS - TOP + 14);
  const path = (points: Array<[number, number]>) =>
    points
      .map(([px, py], index) => `${index ? "L" : "M"}${x(px).toFixed(1)} ${y(py).toFixed(1)}`)
      .join(" ");

  return (
    <svg
      className="rich-figure rich-figure-plot"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={figureAlt(name, messages)}
      focusable="false"
    >
      <path
        className="rich-figure-axis"
        d={`M${LEFT + 6} 4 L${LEFT + 6} ${AXIS} L${PLOT_RIGHT + 8} ${AXIS}`}
        fill="none"
      />
      {plot.areas.map((area, index) => (
        <path key={index} className="rich-figure-area" d={`${path(area)} Z`} />
      ))}
      <text className="rich-figure-axis-label" x={LEFT + 1} y={8} textAnchor="end">
        {plot.axes.y}
      </text>
      <text className="rich-figure-axis-label" x={PLOT_RIGHT + 12} y={AXIS + 3}>
        {plot.axes.x}
      </text>
      {plot.curves.map((curve, index) => (
        <g key={`${curve.label}-${index}`} className={`rich-figure-series rich-figure-series-${index + 1}`}>
          <path className="rich-figure-curve" d={path(curve.points)} />
          {curve.label ? (
            <text
              x={x(curve.labelPoint[0]) + (curve.labelBelow ? -6 : 4)}
              y={y(curve.labelPoint[1]) + (curve.labelBelow ? 10 : -3)}
            >
              {curve.label}
            </text>
          ) : null}
        </g>
      ))}
      {plot.marks.map((mark, index) => (
        <path key={index} className="rich-figure-mark" d={path([mark.from, mark.to])} />
      ))}
      {plot.dots.map((dot) => (
        <g key={`${dot.x}-${dot.y}`} className="rich-figure-dot">
          <circle cx={x(dot.x)} cy={y(dot.y)} r={2.6} />
          {dot.label ? (
            // Far enough right to sit between the two crossing lines.
            <text x={x(dot.x) + 12} y={y(dot.y) + 3}>
              {dot.label}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}

function FigureSegment({ name }: { name: string }) {
  const messages = useMessages();
  if (plotGeometry(name)) {
    return <PlotSegment name={name} />;
  }
  const geometry = figureGeometry(name);
  if (!geometry) {
    return null;
  }
  const x = (value: number) => LEFT + value * (RIGHT - LEFT);
  const y = (value: number) => AXIS - value * (AXIS - TOP);
  const curve = geometry.points
    .map(([px, py], index) => `${index ? "L" : "M"}${x(px).toFixed(1)} ${y(py).toFixed(1)}`)
    .join(" ");
  const area = `${curve} L${x(1).toFixed(1)} ${AXIS} L${x(0).toFixed(1)} ${AXIS} Z`;

  return (
    <svg
      className="rich-figure"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={figureAlt(name, messages)}
      focusable="false"
    >
      <path className="rich-figure-area" d={area} />
      <path className="rich-figure-curve" d={curve} />
      <line className="rich-figure-axis" x1={LEFT - 4} y1={AXIS} x2={RIGHT + 4} y2={AXIS} />
      {geometry.markers.map((marker, index) => {
        // Labels on staggered rows, so close measures never overlap.
        const labelY = 9 + index * 7.5;
        return (
          <g key={marker.label} className="rich-figure-marker">
            <line x1={x(marker.x)} y1={labelY + 2} x2={x(marker.x)} y2={AXIS} />
            <text x={x(marker.x)} y={labelY} textAnchor="middle">
              {marker.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// A T-account as the course draws it: the account's name on top, חובה on
// the right, זכות on the left (Hebrew order), one entry per row, and the
// balance under a dashed rule, on the side it falls on.
const T_ROW = 10;

function TAccountSegment({ body }: { body: string }) {
  const messages = useMessages();
  const account = parseTAccount(body);
  if (!account) {
    return null;
  }
  const rows = Math.max(account.debit.length, account.credit.length, 1);
  const top = 30;
  const bottom = top + rows * T_ROW;
  const height = bottom + 18;
  const DEBIT_X = 118;
  const CREDIT_X = 42;
  const balanceX = /זכות/.test(account.balance) && !/חובה/.test(account.balance) ? CREDIT_X : DEBIT_X;

  return (
    <svg
      className="rich-figure rich-taccount"
      viewBox={`0 0 160 ${height}`}
      role="img"
      aria-label={tAccountAlt(account, messages)}
      focusable="false"
    >
      <text className="rich-taccount-title" x={80} y={10} textAnchor="middle">
        {account.title}
      </text>
      <path className="rich-taccount-rule" d={`M10 14 L150 14 M80 14 L80 ${bottom}`} fill="none" />
      <text className="rich-taccount-side" x={DEBIT_X} y={23} textAnchor="middle">
        ח׳
      </text>
      <text className="rich-taccount-side" x={CREDIT_X} y={23} textAnchor="middle">
        ז׳
      </text>
      {account.debit.map((entry, index) => (
        <text key={`d${index}`} x={DEBIT_X} y={top + 3 + index * T_ROW} textAnchor="middle" direction="ltr">
          {entry}
        </text>
      ))}
      {account.credit.map((entry, index) => (
        <text key={`c${index}`} x={CREDIT_X} y={top + 3 + index * T_ROW} textAnchor="middle" direction="ltr">
          {entry}
        </text>
      ))}
      <path className="rich-taccount-total" d={`M${balanceX - 34} ${bottom + 3} L${balanceX + 34} ${bottom + 3}`} />
      <text className="rich-taccount-balance" x={balanceX} y={bottom + 13} textAnchor="middle" direction="ltr">
        {account.balance}
      </text>
    </svg>
  );
}

export function RichText({ text: source }: { text: string }) {
  const messages = useMessages();
  // The Hebrew vowels are added here and nowhere else (lib/niqqud.ts).
  const text = useNiqqudText(source);
  const segments = parseRichText(text);

  if (segments.every((segment) => segment.kind === "text")) {
    // No markup: the string itself (only a `\$` escape changes anything).
    return <>{plainText(text, messages)}</>;
  }

  return (
    <>
      {segments.map((segment) =>
        segment.kind === "math" ? (
          <MathSegment key={`${segment.start}:${segment.value}`} tex={segment.value} />
        ) : segment.kind === "figure" ? (
          <FigureSegment key={segment.start} name={segment.value} />
        ) : segment.kind === "taccount" ? (
          <TAccountSegment key={segment.start} body={segment.value} />
        ) : segment.kind === "code" ? (
          <code key={segment.start} className="rich-code" dir="ltr">
            {segment.value}
          </code>
        ) : (
          // Bare text, no wrapper: the containers style their spans
          // (`.flashcard-side span`, `.word-pair span`…), and an extra span
          // would pick those rules up.
          <Fragment key={segment.start}>{segment.value}</Fragment>
        )
      )}
    </>
  );
}
