import { test } from "node:test";
import assert from "node:assert/strict";
import { FIGURE_NAMES, figureAlt, figureGeometry, isFigureName, measuresOf, plotGeometry } from "./figures.ts";
import { MICRO_PLOTS } from "./figures-micro.ts";
import { STATS_PLOTS } from "./figures-stats.ts";
import { hasFigure, hasRichMarkup, parseRichText, plainText, withoutRichSegments } from "./rich-text.ts";
import { isClozeText } from "./cloze.ts";

test("every registered drawing has a curve in the unit box and a description", () => {
  assert.ok(FIGURE_NAMES.length >= 6);
  for (const name of FIGURE_NAMES.filter((candidate) => !plotGeometry(candidate))) {
    const geometry = figureGeometry(name);
    assert.ok(geometry, name);
    assert.ok(geometry.points.length > 100, name);
    for (const [x, y] of geometry.points) {
      assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, `${name}: ${x}, ${y}`);
    }
    assert.equal(Math.max(...geometry.points.map(([, y]) => y)), 1, `${name} reaches the top`);
    assert.notEqual(figureAlt(name), name, `${name} has a description`);
  }
  assert.equal(figureGeometry("nope"), null);
  assert.equal(isFigureName("toString"), false, "no prototype key is a drawing");
});

test("the measures fall where the course says", () => {
  const markers = (name: string) =>
    Object.fromEntries(figureGeometry(name)!.markers.map((marker) => [marker.label, marker.x]));

  const right = markers("asym-positive-mesures");
  assert.ok(right.Mo < right.Md && right.Md < right["X̄"], "queue à droite : Mo < Md < X̄");
  const left = markers("asym-negative-mesures");
  assert.ok(left["X̄"] < left.Md && left.Md < left.Mo, "queue à gauche : X̄ < Md < Mo");
  // Far enough apart to read on a small drawing.
  assert.ok(right.Md - right.Mo > 0.1 && right["X̄"] - right.Md > 0.06, JSON.stringify(right));

  assert.deepEqual(Object.keys(markers("cloche-mesures")), ["X̄ = Md = Mo"]);
  assert.deepEqual(figureGeometry("cloche")!.markers, []);
});

test("measuresOf: mode, median and mean of a sampled density", () => {
  const { mode, median, mean } = measuresOf([0, 1, 4, 1, 0]);
  assert.equal(mode, 0.5);
  assert.equal(median, 0.5);
  assert.equal(mean, 0.5);
});

test("[[fig:…]] is a drawing segment, an unknown name stays text", () => {
  const source = "Queue à droite [[fig:asym-positive]] !";
  assert.deepEqual(
    parseRichText(source).map((segment) => [segment.kind, segment.value]),
    [
      ["text", "Queue à droite "],
      ["figure", "asym-positive"],
      ["text", " !"]
    ]
  );
  const figure = parseRichText(source)[1];
  assert.equal(source.slice(figure.start, figure.end), "[[fig:asym-positive]]");
  assert.ok(hasFigure(source) && hasRichMarkup(source));
  assert.equal(plainText(source), `Queue à droite ${figureAlt("asym-positive")} !`);
  assert.equal(withoutRichSegments(source), "Queue à droite  !");

  for (const text of ["[[fig:nope]]", "[[fig:cloche", "[fig:cloche]]", "[[ fig:cloche]]"]) {
    assert.equal(hasRichMarkup(text), false, text);
    assert.equal(plainText(text), text);
  }
  assert.equal(isClozeText("[[fig:cloche]] et ____"), true);
  assert.equal(isClozeText("[[fig:cloche]]"), false);
});

test("every plot has labelled axes and curves drawn inside the box", () => {
  const plots = FIGURE_NAMES.filter((name) => plotGeometry(name));
  assert.ok(plots.length >= 8, plots.join(", "));
  for (const name of plots) {
    const plot = plotGeometry(name)!;
    assert.ok(plot.axes.x && plot.axes.y, name);
    assert.equal(figureGeometry(name), null, `${name} is a plot, not a density`);
    assert.notEqual(figureAlt(name), name, `${name} has a description`);
    for (const curve of plot.curves) {
      assert.ok(curve.points.length > 10, `${name} ${curve.label}`);
      for (const value of [...curve.points.flat(), ...curve.labelPoint]) {
        assert.ok(value >= 0 && value <= 1, `${name} ${curve.label}: ${value}`);
      }
    }
  }
  assert.equal(plotGeometry("cloche"), null);
  assert.equal(plotGeometry("nope"), null);
});

test("MC crosses AVC and ATC at their minimum", () => {
  const plot = plotGeometry("couts-unitaires")!;
  const curve = (label: string) => plot.curves.find((entry) => entry.label === label)!.points;
  const lowest = (points: Array<[number, number]>) =>
    points.reduce((best, point) => (point[1] < best[1] ? point : best));
  const crossing = (a: Array<[number, number]>, b: Array<[number, number]>) => {
    const byX = new Map(b.map(([x, y]) => [x, y]));
    return a
      .filter(([x]) => byX.has(x))
      .reduce((best, point) =>
        Math.abs(point[1] - byX.get(point[0])!) < Math.abs(best[1] - (byX.get(best[0]) ?? Infinity))
          ? point
          : best
      );
  };
  for (const label of ["AVC", "ATC"]) {
    const minimum = lowest(curve(label));
    const meeting = crossing(curve("MC"), curve(label));
    assert.ok(Math.abs(minimum[0] - meeting[0]) < 0.02, `${label}: min ${minimum} vs MC ${meeting}`);
  }
});

test("a price line meets S and D where its dots are, below E for Pmax and P*, above for Pmin", () => {
  const near = (points: Array<[number, number]>, x: number, y: number) =>
    points.some(([px, py]) => Math.abs(px - x) < 0.01 && Math.abs(py - y) < 0.01);
  for (const [name, label, below] of [
    ["prix-max", "Pmax", true],
    ["prix-min", "Pmin", false],
    ["ouverture-import", "P*", true]
  ] as const) {
    const plot = plotGeometry(name)!;
    const curve = (wanted: string) => plot.curves.find((entry) => entry.label === wanted)!.points;
    const equilibrium = plot.dots.find((dot) => dot.label === "E")!;
    assert.ok(near(curve("D"), equilibrium.x, equilibrium.y) && near(curve("S"), equilibrium.x, equilibrium.y), name);
    const crossings = plot.dots.filter((dot) => dot !== equilibrium);
    assert.equal(crossings.length, 2, name);
    const price = curve(label)[0][1];
    assert.equal(price < equilibrium.y, below, `${name}: price ${price} vs E ${equilibrium.y}`);
    const [left, right] = [...crossings].sort((a, b) => a.x - b.x);
    for (const dot of crossings) assert.ok(Math.abs(dot.y - price) < 1e-9, `${name}: dot on the price line`);
    // Below E: S on the left (what is traded or produced locally), D on the right.
    assert.ok(near(curve(below ? "S" : "D"), left.x, left.y), `${name}: left crossing`);
    assert.ok(near(curve(below ? "D" : "S"), right.x, right.y), `${name}: right crossing`);
  }
});

test("a plot name is a figure token too", () => {
  assert.equal(isFigureName("couts-unitaires"), true);
  assert.equal(hasFigure("Coûts [[fig:couts-unitaires]]"), true);
  assert.equal(plainText("[[fig:offre]]"), figureAlt("offre"));
});

test("the micro-economics graphs stay in their box and are all different", () => {
  const names = Object.keys(MICRO_PLOTS);
  assert.ok(names.length > 40);
  const seen = new Map<string, string>();
  for (const name of names) {
    const plot = plotGeometry(name);
    assert.ok(plot, name);
    const points = [
      ...plot.curves.flatMap((curve) => curve.points),
      ...plot.areas.flatMap((area) => area),
      ...plot.marks.flatMap((mark) => [mark.from, mark.to])
    ];
    assert.ok(points.length > 0, name);
    for (const [x, y] of points) {
      assert.ok(x >= -0.001 && x <= 1.001 && y >= -0.001 && y <= 1.001, `${name}: ${x}, ${y}`);
    }
    // Two drawings offered in one question must never be the same picture.
    const picture = JSON.stringify(plot);
    assert.equal(seen.get(picture), undefined, `${name} = ${seen.get(picture)}`);
    seen.set(picture, name);
  }
});

test("the scatter clouds of the statistics lists have the link their name says", () => {
  const correlation = (name: string) => {
    const dots = plotGeometry(name)!.dots;
    const mean = (key: "x" | "y") => dots.reduce((sum, dot) => sum + dot[key], 0) / dots.length;
    const [mx, my] = [mean("x"), mean("y")];
    const sum = (of: (dot: { x: number; y: number }) => number) =>
      dots.reduce((total, dot) => total + of(dot), 0);
    return (
      sum(({ x, y }) => (x - mx) * (y - my)) /
      Math.sqrt(sum(({ x }) => (x - mx) ** 2) * sum(({ y }) => (y - my) ** 2))
    );
  };
  const between = (name: string, low: number, high: number) => {
    const r = correlation(name);
    assert.ok(r > low && r < high, `${name}: r = ${r}`);
  };
  between("nuage-positif-fort", 0.95, 1);
  between("nuage-positif-faible", 0.4, 0.6);
  between("nuage-negatif", -1, -0.8);
  between("nuage-nul", -0.1, 0.1);
});

test("the statistics plots stay in their box", () => {
  for (const name of Object.keys(STATS_PLOTS)) {
    const plot = plotGeometry(name)!;
    const points = [
      ...plot.dots.map(({ x, y }) => [x, y]),
      ...plot.areas.flat(),
      ...plot.marks.flatMap((mark) => [mark.from, mark.to])
    ];
    assert.ok(points.length >= 7, name);
    for (const value of points.flat()) assert.ok(value >= 0 && value <= 1, `${name}: ${value}`);
  }
});
