"use client";

import { useMemo } from "react";
import { Button, IconButton } from "@/components/ui";
import { builtinNiqqud, cardTexts } from "@/lib/builtin-niqqud";
import { useMessages } from "@/lib/i18n/context";
import { useNiqqud } from "@/lib/niqqud-context";
import type { VocabularyItem } from "@/types/vocabulary";

// An alef with a vowel under it: the vowels themselves, as an icon.
const GLYPH = "אָ";

/**
 * Shows or hides the Hebrew vowels (lib/niqqud.ts). Renders nothing when no
 * card of `items` has any, and in the Hebrew version. `compact`: the glyph
 * alone, for the header of an exercise.
 */
export function NiqqudToggle({
  items,
  compact = false
}: {
  items: VocabularyItem[];
  compact?: boolean;
}) {
  const messages = useMessages();
  const niqqud = useNiqqud();
  const applies = useMemo(
    () => items.some((item) => cardTexts(item).some(builtinNiqqud.hasNiqqud)),
    [items]
  );

  if (!niqqud || !applies) {
    return null;
  }

  const glyph = (
    <span className="niqqud-glyph" lang="he" aria-hidden="true">
      {GLYPH}
    </span>
  );

  return compact ? (
    <IconButton
      className="niqqud-toggle"
      label={messages.ui.niqqud}
      aria-pressed={niqqud.shown}
      onClick={niqqud.toggle}
    >
      {glyph}
    </IconButton>
  ) : (
    <Button
      className="niqqud-toggle"
      size="sm"
      variant="secondary"
      icon={glyph}
      aria-pressed={niqqud.shown}
      onClick={niqqud.toggle}
    >
      {messages.ui.niqqud}
    </Button>
  );
}
