"use client";

// Whether Hebrew card texts are shown with their vowels, for the whole app.
// Without a provider, and in the Hebrew version, texts are shown as they are.

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { builtinNiqqud } from "./builtin-niqqud.ts";
import { useLocale } from "./i18n/context.ts";
import { readNiqqudShown, writeNiqqudShown } from "./niqqud.ts";

type NiqqudState = { shown: boolean; toggle: () => void };

const NiqqudContext = createContext<NiqqudState | null>(null);

/** `enabled`: whether the cards on screen are bundled ones (`hasBuiltinCards`). */
export function NiqqudProvider({
  enabled = true,
  children
}: {
  enabled?: boolean;
  children?: ReactNode;
}) {
  const locale = useLocale();
  const [shown, setShown] = useState(true);

  useEffect(() => {
    setShown(readNiqqudShown());
  }, []);

  const toggle = useCallback(() => {
    writeNiqqudShown(!shown);
    setShown(!shown);
  }, [shown]);

  const state = useMemo(
    () => (locale === "fr" && enabled ? { shown, toggle } : null),
    [locale, enabled, shown, toggle]
  );
  return createElement(NiqqudContext.Provider, { value: state }, children);
}

/** The setting and its switch; null where vowels do not apply. */
export const useNiqqud = (): NiqqudState | null => useContext(NiqqudContext);

/** `text` as it must be shown: with its vowels, or as written. */
export const useNiqqudText = (text: string): string => {
  const shown = useNiqqud()?.shown ?? false;
  return useMemo(() => (shown ? builtinNiqqud.pointed(text) : text), [shown, text]);
};
