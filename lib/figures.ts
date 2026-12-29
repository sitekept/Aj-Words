// Built-in drawings a card can show inline: `[[fig:<name>]]` in any card field
// (parsed by lib/rich-text.ts, drawn as SVG by components/RichText.tsx).
//
// Only the names registered here are drawings; any other `[[fig:…]]` stays
// plain text. A drawing is data computed here, never markup from the card, so
// nothing a card holds can inject SVG.
//
// The distribution curves are sampled from real densities, and the « mesures »
// variants place the mode, the median and the mean where they really fall on
// that density (argmax, half the area, centre of mass), so the picture shows
// the order the course teaches (queue à droite : Mo < Md < X̄).
//
// The economics graphs (FPP, production, costs, supply and demand…) are
// « plots »: labelled axes and one or more labelled curves, defined here in
// a unit box and sampled the same way. The cost curves come from one cubic
// variable cost, so MC really crosses AVC and ATC at their minimum.
//
// What a drawing shows, in words (its `alt`), lives in the dictionary
// (lib/i18n/<locale>/figures.ts, one entry per name): `figureAlt`.
//
// Pure and framework-free (no `@/` imports): safe to import from node tests.

import { MICRO_PLOTS } from "./figures-micro.ts";
import { STATS_PLOTS } from "./figures-stats.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";

export type FigureMarker = {
  /** Position on the horizontal axis, 0…1. */
  x: number;
  label: string;
};

export type FigureGeometry = {
  /** The curve, x and y in 0…1 (y = 1 is the highest point). */
  points: Array<[number, number]>;
  markers: FigureMarker[];
};

type FigureDefinition = {
  density: (x: number) => number;
  /** Draw the mode, median and mean. */
  measures?: boolean;
};

const gaussian = (x: number, mean: number, sd: number) =>
  Math.exp(-(((x - mean) / sd) ** 2) / 2);

const bell = (x: number) => gaussian(x, 0.5, 0.13);
// Log-normal (σ = 1, median at 0.28): skewed enough for Mo, Md and X̄ to
// stand apart on a small drawing.
const rightTail = (x: number) => {
  if (x <= 0) return 0;
  const sigma = 1;
  return Math.exp(-((Math.log(x / 0.28) / sigma) ** 2) / 2) / x;
};
const leftTail = (x: number) => rightTail(1 - x);

/** A curve of a plot, as a path in the unit box (null: not drawn there). */
type PlotCurveDefinition = {
  label: string;
  at: (t: number) => [number, number] | null;
  /** Where on the path (0…1) the label sits; the last drawn point by default. */
  labelAt?: number;
  /** The label goes under the line instead of over it: a parallel curve is just above. */
  labelBelow?: boolean;
};

export type PlotDefinition = {
  axes: { x: string; y: string };
  curves: PlotCurveDefinition[];
  dots?: Array<{ x: number; y: number; label: string }>;
  /** Shaded polygons, under the curves. */
  areas?: Array<Array<[number, number]>>;
  /** Straight stretches drawn in bold, over the curves. */
  marks?: PlotMark[];
};

export type PlotMark = { from: [number, number]; to: [number, number] };

export type PlotCurve = {
  label: string;
  points: Array<[number, number]>;
  labelPoint: [number, number];
  labelBelow: boolean;
};

export type PlotGeometry = {
  axes: { x: string; y: string };
  curves: PlotCurve[];
  dots: Array<{ x: number; y: number; label: string }>;
  areas: Array<Array<[number, number]>>;
  marks: PlotMark[];
};

const line =
  (x1: number, y1: number, x2: number, y2: number) =>
  (t: number): [number, number] => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];

// Costs from VC(q) = q³ − 3q² + 4q and FC = 2, for q in 0.3…3, drawn in a
// box of height 7: AVC = q² − 3q + 4 (min at 1.5), MC = 3q² − 6q + 4 (min at
// 1), ATC = AVC + 2/q — MC crosses AVC and ATC at their minimum.
const costCurve = (cost: (q: number) => number) => (t: number): [number, number] | null => {
  const q = 0.3 + 2.7 * t;
  const y = cost(q) / 7;
  return y > 1 ? null : [0.04 + 0.86 * t, y];
};
const avc = (q: number) => q * q - 3 * q + 4;
const mc = (q: number) => 3 * q * q - 6 * q + 4;
const atc = (q: number) => avc(q) + 2 / q;
// TC and VC, same cubic on 0…1, FC = 0.25.
const vc = (t: number) => t ** 3 - 1.2 * t * t + t;

// Cumulative frequency polygon: five classes, F at each upper bound
// (scaled to 0.9 = n). The median is read where F reaches n/2.
const OGIVE_X = [0.04, 0.22, 0.4, 0.58, 0.76, 0.94];
const OGIVE_F = [0, 0.1, 0.35, 0.7, 0.9, 1].map((value) => value * 0.9);
const ogive = (t: number): [number, number] => {
  const segment = Math.min(Math.floor(t * 5), 4);
  const local = t * 5 - segment;
  return [
    OGIVE_X[segment] + (OGIVE_X[segment + 1] - OGIVE_X[segment]) * local,
    OGIVE_F[segment] + (OGIVE_F[segment + 1] - OGIVE_F[segment]) * local
  ];
};
const OGIVE_MEDIAN_X = 0.4 + 0.18 * ((0.5 - 0.35) / (0.7 - 0.35));

// A horizontal price line across the equilibrium plot's D and S (D from
// (0.05, 0.9) to (0.95, 0.1), S from (0.05, 0.1) to (0.95, 0.9), E at 0.5):
// the dots mark where it meets S and D. Below E (price ceiling, world price
// under the domestic one) S is met on the left, D on the right; above E (price
// floor) the other way round.
const demandAt = (price: number) => 0.05 + ((0.9 - price) * 0.9) / 0.8;
const supplyAt = (price: number) => 0.05 + ((price - 0.1) * 0.9) / 0.8;
const priceLinePlot = (label: string, price: number): PlotDefinition => ({
  axes: { x: "X", y: "P" },
  curves: [
    { label: "D", at: line(0.05, 0.9, 0.95, 0.1) },
    { label: "S", at: line(0.05, 0.1, 0.95, 0.9) },
    { label, at: line(0.04, price, 0.95, price) }
  ],
  dots: [
    { x: 0.5, y: 0.5, label: "E" },
    { x: supplyAt(price), y: price, label: "" },
    { x: demandAt(price), y: price, label: "" }
  ]
});

const PLOTS: Record<string, PlotDefinition> = {
  "prix-max": priceLinePlot("Pmax", 0.3),
  "prix-min": priceLinePlot("Pmin", 0.7),
  "ouverture-import": priceLinePlot("P*", 0.3),
  ogive: {
    axes: { x: "x", y: "F" },
    curves: [{ label: "F", at: ogive }],
    dots: [
      ...OGIVE_X.map((x, index) => ({ x, y: OGIVE_F[index], label: "" })),
      { x: OGIVE_MEDIAN_X, y: 0.45, label: "Md" }
    ]
  },
  fpp: {
    axes: { x: "X", y: "Y" },
    curves: [
      {
        label: "",
        at: (t) => [0.9 * Math.sin((t * Math.PI) / 2), 0.9 * Math.cos((t * Math.PI) / 2)]
      }
    ]
  },
  "production-totale": {
    axes: { x: "L", y: "Q" },
    curves: [{ label: "TP", at: (t) => [0.92 * t, 0.9 * (3 * t * t - 2 * t ** 3)] }]
  },
  "mp-ap": {
    axes: { x: "L", y: "Q" },
    curves: [
      { label: "MP", at: (t) => [0.92 * t, (6 * t - 6 * t * t) / 1.6], labelAt: 0.5 },
      { label: "AP", at: (t) => [0.92 * t, (3 * t - 2 * t * t) / 1.6] }
    ],
    dots: [{ x: 0.92 * 0.75, y: 1.125 / 1.6, label: "" }]
  },
  "tc-vc": {
    axes: { x: "X", y: "C" },
    curves: [
      { label: "TC", at: (t) => [0.04 + 0.86 * t, (vc(t) + 0.25) / 1.1] },
      { label: "VC", at: (t) => [0.04 + 0.86 * t, vc(t) / 1.1] },
      { label: "FC", at: (t) => [0.04 + 0.86 * t, 0.25 / 1.1] }
    ]
  },
  "couts-unitaires": {
    axes: { x: "X", y: "C" },
    curves: [
      { label: "MC", at: costCurve(mc) },
      // ATC ends just above AVC: labelled on its left branch instead.
      { label: "ATC", at: costCurve(atc), labelAt: 0.12 },
      { label: "AVC", at: costCurve(avc) }
    ]
  },
  demande: {
    axes: { x: "X", y: "P" },
    curves: [{ label: "D", at: line(0.05, 0.9, 0.9, 0.08) }]
  },
  offre: {
    axes: { x: "X", y: "P" },
    curves: [{ label: "S", at: line(0.05, 0.08, 0.9, 0.9) }]
  },
  equilibre: {
    axes: { x: "X", y: "P" },
    curves: [
      { label: "D", at: line(0.05, 0.9, 0.95, 0.1) },
      { label: "S", at: line(0.05, 0.1, 0.95, 0.9) }
    ],
    dots: [{ x: 0.5, y: 0.5, label: "E" }]
  },
  engel: {
    axes: { x: "X", y: "I" },
    curves: [
      { label: "נורמאלי", at: line(0.45, 0.3, 0.85, 0.88) },
      { label: "ניטראלי", at: line(0.45, 0.3, 0.45, 0.88) },
      { label: "נחות", at: line(0.45, 0.3, 0.1, 0.88) }
    ]
  },
  "monopole-mr": {
    axes: { x: "X", y: "P" },
    curves: [
      { label: "D", at: line(0.05, 0.9, 0.9, 0.08) },
      { label: "MR", at: line(0.05, 0.9, 0.475, 0.08) }
    ]
  },
  ...MICRO_PLOTS,
  ...STATS_PLOTS
};

const FIGURES: Record<string, FigureDefinition> = {
  cloche: { density: bell },
  "bimodale-u": {
    density: (x) => 0.1 + (2 * x - 1) ** 2
  },
  uniforme: {
    density: (x) => (x >= 0.08 && x <= 0.92 ? 1 : 0)
  },
  "asym-positive": { density: rightTail },
  "asym-negative": { density: leftTail },
  multimodale: {
    density: (x) =>
      0.7 * gaussian(x, 0.17, 0.06) + gaussian(x, 0.5, 0.08) + 0.55 * gaussian(x, 0.82, 0.06)
  },
  "cloche-mesures": {
    density: bell,
    measures: true
  },
  "asym-positive-mesures": {
    density: rightTail,
    measures: true
  },
  "asym-negative-mesures": {
    density: leftTail,
    measures: true
  }
};

export const FIGURE_NAMES = [...Object.keys(FIGURES), ...Object.keys(PLOTS)];

const own = (record: object, name: string) => Object.prototype.hasOwnProperty.call(record, name);

export const isFigureName = (name: string): boolean => own(FIGURES, name) || own(PLOTS, name);

/**
 * What drawing `name` shows, in words (aria-label, speech, plain text), in the
 * language of `messages` (French by default); the name itself when it is not
 * a registered drawing.
 */
export const figureAlt = (name: string, messages: Messages = MESSAGES.fr): string => {
  const alts: Readonly<Record<string, string>> = messages.figures.alt;
  return isFigureName(name) && own(alts, name) ? alts[name] : name;
};

const SAMPLES = 160;

/** Mode, median and mean of a sampled density, as positions in 0…1. */
export const measuresOf = (values: number[]): { mode: number; median: number; mean: number } => {
  const step = 1 / (values.length - 1);
  let mode = 0;
  let total = 0;
  let moment = 0;
  values.forEach((value, index) => {
    if (value > values[mode]) mode = index;
    total += value;
    moment += value * index * step;
  });
  let cumulative = 0;
  let median = 0;
  for (let index = 0; index < values.length; index += 1) {
    cumulative += values[index];
    if (cumulative >= total / 2) {
      median = index * step;
      break;
    }
  }
  return { mode: mode * step, median, mean: total ? moment / total : 0.5 };
};

const round = (value: number) => Math.round(value * 1000) / 1000;

/** A plot (labelled axes and curves), or null when `name` is not one. */
export const plotGeometry = (name: string): PlotGeometry | null => {
  if (!own(PLOTS, name)) return null;
  const plot = PLOTS[name];
  const inBox = (point: [number, number] | null): point is [number, number] =>
    point !== null && point.every((value) => value >= 0 && value <= 1);

  const curves = plot.curves.map((curve) => {
    const points = Array.from({ length: SAMPLES + 1 }, (_, index) => curve.at(index / SAMPLES))
      .filter(inBox)
      .map(([x, y]): [number, number] => [round(x), round(y)]);
    const labelled = curve.labelAt === undefined ? null : curve.at(curve.labelAt);
    const labelPoint: [number, number] = inBox(labelled)
      ? [round(labelled[0]), round(labelled[1])]
      : points[points.length - 1];
    return { label: curve.label, points, labelPoint, labelBelow: curve.labelBelow ?? false };
  });
  return {
    axes: plot.axes,
    curves,
    dots: plot.dots ?? [],
    areas: plot.areas ?? [],
    marks: plot.marks ?? []
  };
};

/** The density drawing for a registered name, or null (unknown, or a plot). */
export const figureGeometry = (name: string): FigureGeometry | null => {
  const figure = own(FIGURES, name) ? FIGURES[name] : undefined;
  if (!figure) return null;

  const values = Array.from({ length: SAMPLES + 1 }, (_, index) =>
    Math.max(0, figure.density(index / SAMPLES))
  );
  const peak = Math.max(...values) || 1;
  const points: Array<[number, number]> = values.map((value, index) => [
    round(index / SAMPLES),
    round(value / peak)
  ]);

  const markers: FigureMarker[] = [];
  if (figure.measures) {
    const { mode, median, mean } = measuresOf(values);
    // Within 2 % of the width the three coincide (the bell): one line.
    if (Math.abs(mode - mean) < 0.02 && Math.abs(median - mean) < 0.02) {
      markers.push({ x: round(mean), label: "X̄ = Md = Mo" });
    } else {
      markers.push(
        { x: round(mode), label: "Mo" },
        { x: round(median), label: "Md" },
        { x: round(mean), label: "X̄" }
      );
    }
  }
  return { points, markers };
};
