import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasRichMarkup,
  mapPlainParts,
  parseRichText,
  plainText,
  withoutRichSegments,
} from "./rich-text.ts";
import { getClozePrompt, isClozeText } from "./cloze.ts";

const kinds = (source: string) =>
  parseRichText(source).map((segment) => [segment.kind, segment.value]);

test("plain text is a single text segment", () => {
  assert.deepEqual(kinds("Coût marginal"), [["text", "Coût marginal"]]);
  assert.equal(hasRichMarkup("Coût marginal"), false);
  assert.deepEqual(parseRichText(""), []);
});

test("math and code segments are split out with their offsets", () => {
  const source = "Si $P \\ge MC$ alors `=SUM(A1:A10)` !";
  assert.deepEqual(kinds(source), [
    ["text", "Si "],
    ["math", "P \\ge MC"],
    ["text", " alors "],
    ["code", "=SUM(A1:A10)"],
    ["text", " !"],
  ]);
  for (const segment of parseRichText(source)) {
    if (segment.kind === "math") assert.equal(source.slice(segment.start, segment.end), "$P \\ge MC$");
    if (segment.kind === "code") assert.equal(source.slice(segment.start, segment.end), "`=SUM(A1:A10)`");
  }
  assert.equal(hasRichMarkup(source), true);
});

test("an escaped dollar is a literal dollar, and so is an unclosed one", () => {
  assert.deepEqual(kinds("Prix : 10 \\$"), [["text", "Prix : 10 $"]]);
  assert.deepEqual(kinds("10 $ la pièce"), [["text", "10 $ la pièce"]]);
  assert.deepEqual(kinds("l`arbre"), [["text", "l`arbre"]]);
  assert.equal(hasRichMarkup("10 $ la pièce"), false);
});

test("prices in prose are not math (pandoc spacing rule)", () => {
  assert.deepEqual(kinds("5 $ et 10 $"), [["text", "5 $ et 10 $"]]);
  assert.deepEqual(kinds("de $5 à $10"), [["text", "de $5 à $10"]]);
  assert.deepEqual(kinds("$P \\ge 2$ ok"), [["math", "P \\ge 2"], ["text", " ok"]]);
});

test("an empty pair is not markup", () => {
  assert.deepEqual(kinds("$$ et ``"), [["text", "$$ et ``"]]);
});

test("a backslash-dollar inside math stays TeX", () => {
  assert.deepEqual(kinds("$a \\$ b$"), [["math", "a \\$ b"]]);
});

test("plainText drops delimiters and keeps sources", () => {
  assert.equal(plainText("Coût : $TC = FC + VC$"), "Coût : TC = FC + VC");
  assert.equal(plainText("`COUNTA` compte"), "COUNTA compte");
});

test("mapPlainParts and withoutRichSegments leave markup alone", () => {
  assert.equal(mapPlainParts("a_b $x_i$ c", (part) => part.toUpperCase()), "A_B $x_i$ C");
  assert.equal(withoutRichSegments("a $x__i$ `y__z` b"), "a   b");
});

test("underscores inside math or code are never a cloze blank", () => {
  assert.equal(isClozeText("$x__i$"), false);
  assert.equal(isClozeText("`a__b`"), false);
  assert.equal(isClozeText("Le ____ de $x_i$"), true);
  assert.equal(getClozePrompt("Le __ de $x__i$"), "Le ______ de $x__i$");
});

test("a T-account token parses into its four fields, anything else stays text", async () => {
  const { parseTAccount, hasTAccount, tAccountAlt } = await import("./rich-text.ts");
  const source = "[[T:מזומנים|200,000 (1); 20,000 (7)|12,000 (2)|208,000 (חובה)]]";
  assert.deepEqual(kinds(source), [["taccount", "מזומנים|200,000 (1); 20,000 (7)|12,000 (2)|208,000 (חובה)"]]);
  assert.deepEqual(parseTAccount("מזומנים|200,000 (1); 20,000 (7)|—|220,000 (חובה)"), {
    title: "מזומנים",
    debit: ["200,000 (1)", "20,000 (7)"],
    credit: [],
    balance: "220,000 (חובה)",
  });
  assert.equal(hasTAccount(source), true);
  // Three fields, no title, or no closing: plain text.
  assert.equal(hasTAccount("[[T:מזומנים|1|2]]"), false);
  assert.equal(hasTAccount("[[T:|1|2|3]]"), false);
  assert.equal(hasTAccount("[[T:א|1|2|3"), false);
  // A balance must say its side.
  assert.equal(hasTAccount("[[T:א|1 (1)|—|1]]"), false);
  // Its plain form says both sides and the balance.
  const account = parseTAccount("ספקים|6,000 (2)|14,000 (7)|8,000 (זכות)")!;
  assert.equal(plainText("[[T:ספקים|6,000 (2)|14,000 (7)|8,000 (זכות)]]"), tAccountAlt(account));
  assert.match(tAccountAlt(account), /חובה : 6,000 \(2\) ; זכות : 14,000 \(7\) ; solde 8,000 \(זכות\)/);
});
