"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useMessages } from "@/lib/i18n/context";
import { motivationFor } from "@/lib/motivation";

// A passing word of encouragement every ten words (lib/motivation.ts). It never
// blocks anything: fixed at the top of the screen, over the logo rather than
// over the exercise, and pointer-events: none, so a tap goes through it even
// on a phone. It stays about three seconds, then fades (no fade under
// prefers-reduced-motion, see app/globals.css).

export interface MotivationMessage {
  /** Bumped for every toast, so the same text twice still restarts the timer. */
  id: number;
  text: string;
}

const VISIBLE_MS = 3000;
const FADE_MS = 400;

/**
 * The toast state of an exercise: `celebrate(count)` shows a phrase when
 * `count` is a milestone (10, 20, 30…) and does nothing otherwise; a phrase is
 * never the same as the one before it.
 */
export function useMotivationToast() {
  const [message, setMessage] = useState<MotivationMessage | null>(null);
  const previousRef = useRef<string | null>(null);
  const idRef = useRef(0);
  const messages = useMessages();

  const celebrate = useCallback((count: number) => {
    const text = motivationFor(count, previousRef.current, Math.random, messages);
    if (!text) {
      return;
    }
    previousRef.current = text;
    idRef.current += 1;
    setMessage({ id: idRef.current, text });
  }, [messages]);

  const dismiss = useCallback(() => setMessage(null), []);

  return { message, celebrate, dismiss };
}

interface MotivationToastProps {
  message: MotivationMessage | null;
  onDismiss: () => void;
}

export function MotivationToast({ message, onDismiss }: MotivationToastProps) {
  const [leaving, setLeaving] = useState(false);
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  const messageId = message?.id;
  useEffect(() => {
    if (messageId === undefined) {
      return;
    }

    setLeaving(false);
    const fade = window.setTimeout(() => setLeaving(true), VISIBLE_MS);
    const done = window.setTimeout(() => onDismissRef.current(), VISIBLE_MS + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(done);
    };
  }, [messageId]);

  // The live region is mounted for the whole exercise and only its content
  // changes: a region created together with its text is not reliably read.
  return (
    <div className="motivation-toast-region" role="status" aria-live="polite">
      {message ? (
        <p
          key={message.id}
          className={leaving ? "motivation-toast is-leaving" : "motivation-toast"}
        >
          <Sparkles size={18} aria-hidden="true" />
          <span>{message.text}</span>
        </p>
      ) : null}
    </div>
  );
}
