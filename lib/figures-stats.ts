// The plots of the statistics lists: the scatter clouds offered beside each
// other, the error of a prediction, a histogram with classes of unequal
// widths. Registered by lib/figures.ts; described in words in
// lib/i18n/<locale>/figures.ts, where a description says what is DRAWN and
// never names the notion it answers.

import type { PlotDefinition } from "./figures.ts";

type Point = [number, number];

const cloud = (points: Point[]): PlotDefinition => ({
  axes: { x: "X", y: "Y" },
  curves: [],
  dots: points.map(([x, y]) => ({ x, y, label: "" }))
});

// The regression line of `regression-erreur`, and the point whose error is drawn.
const fitted = (x: number) => 0.18 + 0.62 * x;
const FAR: Point = [0.62, 0.86];

// Classes 0-10, 10-40, 40-50 and 50-90, densities 2 ; 1,5 ; 2,5 ; 1.
const bars = (classes: Array<{ from: number; to: number; density: number }>): PlotDefinition => {
  const x = (value: number) => (value / 90) * 0.88;
  const y = (density: number) => density / 2.9;
  const corners = classes.map(({ from, to, density }): Point[] => [
    [x(from), 0],
    [x(from), y(density)],
    [x(to), y(density)],
    [x(to), 0]
  ]);
  return {
    axes: { x: "X", y: "d" },
    curves: [],
    areas: corners,
    marks: corners.flatMap(([a, b, c, d]) => [
      { from: a, to: b },
      { from: b, to: c },
      { from: c, to: d }
    ])
  };
};

export const STATS_PLOTS: Record<string, PlotDefinition> = {
  "nuage-positif-fort": cloud([
    [0.08, 0.14], [0.17, 0.17], [0.26, 0.3], [0.35, 0.33], [0.44, 0.46],
    [0.53, 0.48], [0.62, 0.62], [0.71, 0.64], [0.8, 0.78], [0.88, 0.82]
  ]),
  "nuage-positif-faible": cloud([
    [0.08, 0.3], [0.17, 0.58], [0.26, 0.16], [0.35, 0.66], [0.44, 0.34],
    [0.53, 0.8], [0.62, 0.4], [0.71, 0.84], [0.8, 0.44], [0.88, 0.72]
  ]),
  "nuage-negatif": cloud([
    [0.08, 0.84], [0.17, 0.7], [0.26, 0.76], [0.35, 0.58], [0.44, 0.6],
    [0.53, 0.42], [0.62, 0.46], [0.71, 0.26], [0.8, 0.3], [0.88, 0.12]
  ]),
  "nuage-nul": cloud([
    [0.1, 0.5], [0.2, 0.8], [0.22, 0.2], [0.4, 0.62], [0.42, 0.32],
    [0.56, 0.84], [0.58, 0.14], [0.76, 0.74], [0.78, 0.24], [0.88, 0.5]
  ]),
  "regression-erreur": {
    axes: { x: "X", y: "Y" },
    curves: [{ label: "Ŷ", at: (t) => [0.04 + 0.84 * t, fitted(0.04 + 0.84 * t)] }],
    dots: [
      { x: 0.14, y: 0.2, label: "" },
      { x: 0.3, y: 0.44, label: "" },
      { x: 0.46, y: 0.36, label: "" },
      { x: FAR[0], y: FAR[1], label: "" },
      { x: 0.8, y: 0.58, label: "" }
    ],
    marks: [{ from: [FAR[0], fitted(FAR[0])], to: FAR }]
  },
  "histogramme-inegal": bars([
    { from: 0, to: 10, density: 2 },
    { from: 10, to: 40, density: 1.5 },
    { from: 40, to: 50, density: 2.5 },
    { from: 50, to: 90, density: 1 }
  ])
};
