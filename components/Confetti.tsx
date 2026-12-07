"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// A one-shot confetti burst over the whole viewport, drawn on a canvas with no
// dependency. Purely decorative: aria-hidden, pointer-events: none (see
// .confetti-canvas in app/globals.css), and nothing at all — not even the
// canvas — under prefers-reduced-motion. It fires once on mount; remount it
// (a new `key`) to fire again.

export type ConfettiVariant = "normal" | "big";

interface ConfettiProps {
  /** "big" for a great result: more pieces, launched from three points. */
  variant?: ConfettiVariant;
}

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  wobble: number;
  wobbleSpeed: number;
  width: number;
  height: number;
  color: string;
  round: boolean;
}

const DURATION_MS = 2600;
const FADE_MS = 700;
const GRAVITY = 0.00075; // px per ms²
const DRAG = 0.9985; // per ms

// The app's own colours, read from :root so the burst follows the palette.
const PALETTE_VARIABLES = ["--primary", "--accent", "--indigo", "--warning", "--success"];
const FALLBACK_PALETTE = ["#2d6f68", "#f26d5b", "#4c5bd5", "#a96516", "#25764e"];

const readPalette = (): string[] => {
  const styles = getComputedStyle(document.documentElement);
  const colors = PALETTE_VARIABLES.map((name) => styles.getPropertyValue(name).trim()).filter(
    Boolean
  );
  // A sunny gold rounds it off: the palette alone is a little sober for a party.
  return [...(colors.length ? colors : FALLBACK_PALETTE), "#f2b84b"];
};

const prefersReducedMotion = () =>
  typeof window === "undefined" ||
  typeof window.matchMedia !== "function" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const createPieces = (
  variant: ConfettiVariant,
  width: number,
  height: number,
  palette: string[]
): Piece[] => {
  // Launch points, as fractions of the viewport, with the direction they
  // throw towards (radians; -π/2 is straight up).
  const origins =
    variant === "big"
      ? [
          { x: 0.5, y: 0.42, aim: -Math.PI / 2, spread: Math.PI * 0.9 },
          { x: 0.04, y: 0.72, aim: -Math.PI / 3, spread: Math.PI / 4 },
          { x: 0.96, y: 0.72, aim: (-2 * Math.PI) / 3, spread: Math.PI / 4 }
        ]
      : [{ x: 0.5, y: 0.4, aim: -Math.PI / 2, spread: Math.PI * 0.85 }];
  const count = variant === "big" ? 200 : 120;
  // Throws scale with the screen, so a phone is not overshot.
  const power = Math.min(1.25, Math.max(0.75, Math.min(width, height) / 700));

  return Array.from({ length: count }, (_, index) => {
    const origin = origins[index % origins.length];
    const angle = origin.aim + (Math.random() - 0.5) * origin.spread;
    const speed = (0.55 + Math.random() * 0.75) * power; // px per ms
    const size = 6 + Math.random() * 6;

    return {
      x: origin.x * width,
      y: origin.y * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.02,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.006 + Math.random() * 0.008,
      width: size,
      height: size * (0.45 + Math.random() * 0.35),
      color: palette[index % palette.length],
      round: Math.random() < 0.22
    };
  });
};

export function Confetti({ variant = "normal" }: ConfettiProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Off until mounted: the server cannot know the motion preference, and a
  // reduced-motion user must never get the canvas, even for a frame.
  const [active, setActive] = useState(false);
  // The variant the burst started with; a later prop change does not restart it.
  const variantRef = useRef(variant);

  useEffect(() => {
    if (!prefersReducedMotion()) {
      setActive(true);
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!active || !canvas || !context) {
      return;
    }

    let width = window.innerWidth;
    let height = window.innerHeight;

    // Sharp on high-density screens: the backing store is scaled by the
    // device pixel ratio (capped, a 3× phone gains nothing visible past 2).
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const pieces = createPieces(variantRef.current, width, height, readPalette());
    let frame = 0;
    let start: number | null = null;
    let last = 0;

    const draw = (now: number) => {
      if (start === null) {
        start = now;
        last = now;
      }
      const elapsed = now - start;
      // Clamped: a tab returning from the background must not teleport pieces.
      const dt = Math.min(48, now - last);
      last = now;

      context.clearRect(0, 0, width, height);
      if (elapsed >= DURATION_MS) {
        setActive(false);
        return;
      }

      context.globalAlpha = Math.min(1, (DURATION_MS - elapsed) / FADE_MS);
      const drag = Math.pow(DRAG, dt);

      for (const piece of pieces) {
        piece.vx *= drag;
        piece.vy = piece.vy * drag + GRAVITY * dt;
        piece.wobble += piece.wobbleSpeed * dt;
        piece.x += piece.vx * dt + Math.sin(piece.wobble) * 0.25;
        piece.y += piece.vy * dt;
        piece.angle += piece.spin * dt;

        if (piece.y - piece.height > height) {
          continue;
        }

        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(piece.angle);
        // The cosine squash makes each piece look like it flips in the air.
        context.scale(1, Math.cos(piece.wobble));
        context.fillStyle = piece.color;
        if (piece.round) {
          context.beginPath();
          context.arc(0, 0, piece.height * 0.7, 0, Math.PI * 2);
          context.fill();
        } else {
          context.fillRect(-piece.width / 2, -piece.height / 2, piece.width, piece.height);
        }
        context.restore();
      }

      frame = window.requestAnimationFrame(draw);
    };

    frame = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [active]);

  if (!active) {
    return null;
  }

  // Portalled to <body>, like Modal: an ancestor with a transform (a view's
  // entrance animation) would otherwise pin the fixed canvas to itself.
  return createPortal(
    <canvas ref={canvasRef} className="confetti-canvas" aria-hidden="true" />,
    document.body
  );
}
