import test from "node:test";
import assert from "node:assert/strict";
import { arrowKeyStep, cardDir, fieldDir, hasHebrew, explanationDir } from "./text-direction.ts";

test("hasHebrew sees Hebrew letters, niqqud and presentation forms only", () => {
  assert.equal(hasHebrew("שלום"), true);
  assert.equal(hasHebrew('"Unless X" = אלא אם'), true);
  assert.equal(hasHebrew("$\\text{שדה א'}$"), true);
  assert.equal(hasHebrew("בְּ"), true);
  assert.equal(hasHebrew("שׁ"), true);
  assert.equal(hasHebrew("emerge"), false);
  assert.equal(hasHebrew("$E = A - L$"), false);
  assert.equal(hasHebrew("héb. : عربى"), false);
  assert.equal(hasHebrew(""), false);
  assert.equal(hasHebrew(null), false);
  assert.equal(hasHebrew(undefined), false);
});

test("cardDir: right to left for Hebrew text in the Hebrew version, auto otherwise", () => {
  assert.equal(cardDir('"Unless X" = אלא אם', "he"), "rtl");
  assert.equal(cardDir("אלא אם", "he"), "rtl");
  assert.equal(cardDir("emerge", "he"), "auto");
  assert.equal(cardDir("$E = A - L$", "he"), "auto");
  assert.equal(cardDir("", "he"), "auto");
});

test("cardDir never changes the French page", () => {
  assert.equal(cardDir('"Unless X" = אלא אם', "fr"), "auto");
  assert.equal(cardDir("אלא אם", "fr"), "auto");
  assert.equal(cardDir("bonjour", "fr"), "auto");
  assert.equal(cardDir(undefined, "fr"), "auto");
});

test("arrowKeyStep: left and right swap in a right-to-left page, up and down do not", () => {
  assert.equal(arrowKeyStep("ArrowRight", false), 1);
  assert.equal(arrowKeyStep("ArrowLeft", false), -1);
  assert.equal(arrowKeyStep("ArrowRight", true), -1);
  assert.equal(arrowKeyStep("ArrowLeft", true), 1);
  for (const rtl of [false, true]) {
    assert.equal(arrowKeyStep("ArrowDown", rtl), 1);
    assert.equal(arrowKeyStep("ArrowUp", rtl), -1);
    assert.equal(arrowKeyStep("Enter", rtl), 0);
    assert.equal(arrowKeyStep("a", rtl), 0);
  }
});

test("fieldDir: an empty field starts right to left in Hebrew, then follows what is typed", () => {
  assert.equal(fieldDir("", "he"), "rtl");
  assert.equal(fieldDir("a", "he"), "auto");
  assert.equal(fieldDir("שלום", "he"), "auto");
  assert.equal(fieldDir(" ", "he"), "auto");
});

test("fieldDir never changes the French page", () => {
  assert.equal(fieldDir("", "fr"), "auto");
  assert.equal(fieldDir("שלום", "fr"), "auto");
  assert.equal(fieldDir("bonjour", "fr"), "auto");
});

test("explanationDir: a French remark opening with Hebrew reads left to right", () => {
  assert.equal(explanationDir("אף ש- = bien que, malgré le fait que", "fr"), "ltr");
  assert.equal(explanationDir("השולחן ליד החלון.", "fr"), "auto");
  assert.equal(explanationDir("shalom · la paix", "fr"), "auto");
  assert.equal(explanationDir("$\\text{abcdef}$ הון עצמי", "fr"), "auto");
});

test("explanationDir: in Hebrew, like any card text", () => {
  assert.equal(explanationDir("Unless X = אלא אם", "he"), "rtl");
  assert.equal(explanationDir("shalom", "he"), "auto");
});
