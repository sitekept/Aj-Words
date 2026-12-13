"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/lib/i18n/context";
import { cardDir } from "@/lib/text-direction";

/**
 * Keeps one card text whole inside a line that joins several (« prompt /
 * answer », « word / translation », « a, b, c »): in the Hebrew version each
 * part is a bidi isolate with its own direction, so a Latin word or a formula
 * next to a Hebrew one can neither reorder with it nor drag the separator
 * across. `text` is the part's source, to decide its direction. A part with
 * no Hebrew letter (an English sentence, a formula) is also kept in one box
 * by the stylesheet (`.card-isolate[dir="auto"]`), so a long sentence wraps on
 * lines of its own instead of in the middle of the Hebrew line.
 *
 * In French it renders its children bare — no element, the DOM is unchanged.
 */
export function Isolate({ text, children }: { text: string; children: ReactNode }) {
  const locale = useLocale();
  if (locale !== "he") {
    return <>{children}</>;
  }
  return (
    <bdi className="card-isolate" dir={cardDir(text, locale)}>
      {children}
    </bdi>
  );
}
