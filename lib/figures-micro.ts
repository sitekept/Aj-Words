// The plots of the micro-economics questions: for each graph that is an
// answer, the wrong graphs offered beside it, drawn in the same style (same
// axes, same labels, one difference that matters). Registered by
// lib/figures.ts; described in words in lib/i18n/<locale>/figures.ts, where a
// description says what is DRAWN and never names the notion it answers.

import type { PlotDefinition } from "./figures.ts";

type Point = [number, number];

const line =
  (x1: number, y1: number, x2: number, y2: number) =>
  (t: number): Point => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];

/** A path through `points`, each segment taking the same share of 0…1. */
const through =
  (...points: Point[]) =>
  (t: number): Point => {
    const last = points.length - 1;
    const index = Math.min(Math.floor(t * last), last - 1);
    const local = t * last - index;
    const [x1, y1] = points[index];
    const [x2, y2] = points[index + 1];
    return [x1 + (x2 - x1) * local, y1 + (y2 - y1) * local];
  };

// ---------------------------------------------------------------------------
// Production possibilities: the course's broken line A–C–B.

const Y_MAX = 0.85;
const X_MAX = 0.85;
const C: Point = [0.55, 0.6];
const BROKEN: Point[] = [[0, Y_MAX], C, [X_MAX, 0]];

const fppShape = (at: (t: number) => Point): PlotDefinition => ({
  axes: { x: "X", y: "Y" },
  curves: [{ label: "", at }]
});

const fppPoint = (x: number, y: number): PlotDefinition => ({
  ...fppShape(through(...BROKEN)),
  dots: [{ x, y, label: "A" }]
});

/** C with its two guides, and one stretch of an axis in bold. */
const fppStretch = (from: Point, to: Point): PlotDefinition => ({
  axes: { x: "X", y: "Y" },
  curves: [
    { label: "", at: through(...BROKEN) },
    { label: "", at: line(0, C[1], C[0], C[1]) },
    { label: "", at: line(C[0], C[1], C[0], 0) }
  ],
  dots: [{ x: C[0], y: C[1], label: "C" }],
  marks: [{ from, to }]
});

// ---------------------------------------------------------------------------
// Marginal product and marginal cost, one curve each.

const oneCurve = (x: string, y: string, label: string, at: (t: number) => Point): PlotDefinition => ({
  axes: { x, y },
  curves: [{ label, at }]
});

const hump = (t: number): Point => [0.05 + 0.85 * t, 0.2 + 0.62 * (1 - ((t - 0.3) / 0.7) ** 2)];
const bowl = (t: number): Point => [0.05 + 0.85 * t, 0.82 - 0.62 * (1 - ((t - 0.3) / 0.7) ** 2)];

/** The marginal cost of units 1 to 4 as steps of equal width. */
const steps = (...heights: number[]): PlotDefinition =>
  oneCurve(
    "X",
    "P",
    "S",
    through(
      ...heights.flatMap((height, index): Point[] => [
        [0.02 + index * 0.21, height],
        [0.02 + (index + 1) * 0.21, height]
      ])
    )
  );

// ---------------------------------------------------------------------------
// The producer's areas: S from the origin side, the price line, X* where they
// meet.

const PRICE = 0.6;
const S_START = 0.05;
const S_END = 0.9;
const X_STAR = ((PRICE - S_START) / (S_END - S_START)) * 0.95;

const producerArea = (...area: Point[]): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [
    { label: "S", at: line(0, S_START, 0.95, S_END) },
    { label: "P", at: line(0, PRICE, 0.95, PRICE) },
    { label: "", at: line(X_STAR, PRICE, X_STAR, 0) }
  ],
  areas: [area]
});

// ---------------------------------------------------------------------------
// Supply and demand: D from (0.05, 0.9) to (0.95, 0.1), S its mirror, E at 0.5.

const D = line(0.05, 0.9, 0.95, 0.1);
const S = line(0.05, 0.1, 0.95, 0.9);
const demandX = (price: number) => 0.05 + ((0.9 - price) * 0.9) / 0.8;
const supplyX = (price: number) => 0.05 + ((price - 0.1) * 0.9) / 0.8;

// Each curve moved by 0.2 along X, cut where it leaves the drawing.
const D_RIGHT = line(0.25, 0.9, 0.95, 0.9 - (0.7 * 0.8) / 0.9);
const D_LEFT = line(0.05, 0.9 - (0.2 * 0.8) / 0.9, 0.75, 0.1);
const S_RIGHT = line(0.25, 0.1, 0.95, 0.1 + (0.7 * 0.8) / 0.9);
const S_LEFT = line(0.05, 0.1 + (0.2 * 0.8) / 0.9, 0.75, 0.9);
/** How far E moves when one curve moves by 0.2: half of it along X. */
const DX = 0.1;
const DY = (0.1 * 0.8) / 0.9;

const shift = (
  label: string,
  at: (t: number) => Point,
  x: number,
  y: number,
  labelBelowAt?: number
): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [
    { label: "D", at: D },
    { label: "S", at: S },
    { label, at, labelAt: labelBelowAt, labelBelow: labelBelowAt !== undefined }
  ],
  dots: [
    { x: 0.5, y: 0.5, label: "" },
    { x, y, label: "" }
  ]
});

const equilibriumAt = (x: number, y: number): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [
    { label: "D", at: D },
    { label: "S", at: S }
  ],
  dots: [{ x, y, label: "E" }]
});

/** The price P₁ across D and S, one stretch of it in bold. */
const priceStretch = (price: number, from: number, to: number): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [
    { label: "D", at: D },
    { label: "S", at: S },
    { label: "P₁", at: line(0, price, 0.95, price) }
  ],
  marks: [{ from: [from, price], to: [to, price] }]
});

const LOW = 0.3;
const HIGH = 0.7;

const along = (label: string, at: (t: number) => Point, a: number, b: number): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [{ label, at }],
  dots: [
    { x: at(a)[0], y: at(a)[1], label: "A" },
    { x: at(b)[0], y: at(b)[1], label: "B" }
  ]
});

const pair = (
  label: string,
  at: (t: number) => Point,
  moved: (t: number) => Point
): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [
    { label, at },
    { label: `${label}′`, at: moved }
  ]
});

export const MICRO_PLOTS: Record<string, PlotDefinition> = {
  "fpp-lineaire": fppShape(line(0, Y_MAX, X_MAX, 0)),
  "fpp-coudee": fppShape(through(...BROKEN)),
  "fpp-coudee-inverse": fppShape(through([0, Y_MAX], [0.25, 0.3], [X_MAX, 0])),
  "fpp-convexe": fppShape((t) => [
    0.9 * (1 - Math.cos((t * Math.PI) / 2)),
    0.9 * (1 - Math.sin((t * Math.PI) / 2))
  ]),
  "fpp-croissante": fppShape(line(0, 0.05, X_MAX, Y_MAX)),
  "fpp-point-dedans": fppPoint(0.3, 0.35),
  "fpp-point-dessus": fppPoint(...C),
  "fpp-point-dehors": fppPoint(0.76, 0.78),
  "fpp-point-segment": fppPoint(0.7, 0.3),
  "fpp-ymax-yc": fppStretch([0, C[1]], [0, Y_MAX]),
  "fpp-yc": fppStretch([0, 0], [0, C[1]]),
  "fpp-xmax-xc": fppStretch([C[0], 0], [X_MAX, 0]),
  "fpp-xc": fppStretch([0, 0], [C[0], 0]),

  "mp-monte-baisse": oneCurve("L", "Q", "MP", hump),
  "mp-croissante": oneCurve("L", "Q", "MP", line(0.05, 0.2, 0.9, 0.85)),
  "mp-constante": oneCurve("L", "Q", "MP", line(0.05, 0.5, 0.9, 0.5)),
  "mp-baisse-monte": oneCurve("L", "Q", "MP", bowl),

  "mc-croissante": oneCurve("X", "C", "MC", line(0.05, 0.15, 0.9, 0.85)),
  "mc-decroissante": oneCurve("X", "C", "MC", line(0.05, 0.85, 0.9, 0.15)),
  "mc-constante": oneCurve("X", "C", "MC", line(0.05, 0.5, 0.9, 0.5)),
  "mc-monte-baisse": oneCurve("X", "C", "MC", hump),

  "marches-croissantes": steps(0.2, 0.4, 0.6, 0.8),
  "marches-decroissantes": steps(0.8, 0.6, 0.4, 0.2),
  "marches-plates": steps(0.5, 0.5, 0.5, 0.5),
  "marches-desordre": steps(0.2, 0.6, 0.4, 0.8),

  "aire-rectangle": producerArea([0, 0], [0, PRICE], [X_STAR, PRICE], [X_STAR, 0]),
  "aire-sous-s": producerArea([0, 0], [0, S_START], [X_STAR, PRICE], [X_STAR, 0]),
  "aire-entre-p-s": producerArea([0, S_START], [0, PRICE], [X_STAR, PRICE]),
  "aire-apres-x": producerArea([X_STAR, PRICE], [0.95, S_END], [0.95, PRICE]),

  "offre-decroissante": oneCurve("X", "P", "S", line(0.05, 0.9, 0.9, 0.08)),
  "offre-verticale": oneCurve("X", "P", "S", line(0.5, 0.05, 0.5, 0.88)),
  "offre-horizontale": oneCurve("X", "P", "S", line(0.05, 0.5, 0.9, 0.5)),
  "demande-croissante": oneCurve("X", "P", "D", line(0.05, 0.08, 0.9, 0.9)),
  "demande-verticale": oneCurve("X", "P", "D", line(0.5, 0.05, 0.5, 0.88)),
  "demande-horizontale": oneCurve("X", "P", "D", line(0.05, 0.5, 0.9, 0.5)),

  "d-le-long": along("D", D, 0.25, 0.7),
  "s-le-long": along("S", S, 0.3, 0.75),
  "d-deplacee": pair("D", D, D_RIGHT),
  "s-deplacee": pair("S", S, S_RIGHT),

  "d-droite": shift("D′", D_RIGHT, 0.5 + DX, 0.5 + DY),
  "d-gauche": shift("D′", D_LEFT, 0.5 - DX, 0.5 - DY, 0.15),
  "s-droite": shift("S′", S_RIGHT, 0.5 + DX, 0.5 - DY),
  "s-gauche": shift("S′", S_LEFT, 0.5 - DX, 0.5 + DY),

  "equilibre-offre-haut": equilibriumAt(supplyX(HIGH), HIGH),
  "equilibre-demande-haut": equilibriumAt(demandX(HIGH), HIGH),
  "equilibre-demande-bas": equilibriumAt(demandX(LOW), LOW),

  "prix-bas-ecart": priceStretch(LOW, supplyX(LOW), demandX(LOW)),
  "prix-bas-offert": priceStretch(LOW, 0, supplyX(LOW)),
  "prix-bas-demande": priceStretch(LOW, 0, demandX(LOW)),
  "prix-haut-ecart": priceStretch(HIGH, demandX(HIGH), supplyX(HIGH)),
  "prix-haut-offert": priceStretch(HIGH, 0, supplyX(HIGH)),
  "prix-haut-demande": priceStretch(HIGH, 0, demandX(HIGH))
};
