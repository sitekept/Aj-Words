"use client";

// Renders a card field that may carry inline markup (lib/rich-text.ts):
// `$…$` as KaTeX math, `` `…` `` as code, everything else as plain text.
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
import { parseRichText, plainText } from "@/lib/rich-text";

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

export function RichText({ text }: { text: string }) {
  const segments = parseRichText(text);

  if (segments.every((segment) => segment.kind === "text")) {
    // No markup: the string itself (only a `\$` escape changes anything).
    return <>{plainText(text)}</>;
  }

  return (
    <>
      {segments.map((segment) =>
        segment.kind === "math" ? (
          <MathSegment key={`${segment.start}:${segment.value}`} tex={segment.value} />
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
