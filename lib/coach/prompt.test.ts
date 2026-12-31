import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCoachRequest,
  coachInstruction,
  COACH_LIMITS,
  looksPrivate,
  toPayload,
  verdictsFor,
  type CoachRequest
} from "./prompt.ts";
import { builtinListsFor } from "../builtin-vocabulary.ts";

const base = { question: "previously", correct: "auparavant", answer: "bientôt", note: "héb. : קודם", locale: "fr" as const };

test("only the five fields leave, whatever object is handed over", () => {
  const built = buildCoachRequest(base);
  assert.ok(built.ok);
  const wide = { ...built.request, firstName: "Dana", uid: "u1", email: "d@example.com" } as CoachRequest;
  assert.deepEqual(JSON.parse(toPayload(wide)), {
    question: "previously",
    correct: "auparavant",
    answer: "bientôt",
    note: "héb. : קודם",
    language: "fr"
  });
});

test("an e-mail address or a phone number sends nothing", () => {
  for (const answer of [
    "dana.levi@example.com",
    "écris à dana@example",
    "dana @ example.com",
    "054-123-4567",
    "+972 54 123 4567",
    "06.12.34.56.78",
    "(054) 1234567",
    "0\u200b541234567",
    "٠٥٤١٢٣٤٥٦٧".normalize("NFKC").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
  ]) {
    assert.equal(looksPrivate(answer), true, answer);
    assert.deepEqual(buildCoachRequest({ ...base, answer }), { ok: false, reason: "private" });
  }
  for (const answer of ["100,000", "1,234,567", "0,8", "2018", "a = 2, b = 3", "demain"]) {
    assert.equal(looksPrivate(answer), false, answer);
  }
});

test("no option of the bundled library is taken for a phone number or an address", () => {
  for (const locale of ["fr", "he"] as const) {
    for (const list of builtinListsFor(locale)) {
      for (const item of list.items) {
        for (const text of [item.word, item.translation, item.note ?? "", ...(item.distractors ?? [])]) {
          const built = buildCoachRequest({ ...base, question: text || "q", correct: text || "c", note: text, locale });
          assert.ok(built.ok, `${item.id}: ${text}`);
          assert.ok(text.length <= COACH_LIMITS.correct, item.id);
        }
        for (const option of item.distractors ?? []) {
          if (!option.includes("[[")) assert.equal(looksPrivate(option), false, option);
        }
      }
    }
  }
});

test("lengths are bounded: a long answer is refused, a long note is cut between two parts", () => {
  assert.deepEqual(buildCoachRequest({ ...base, answer: "a ".repeat(400) }), { ok: false, reason: "too-long" });
  assert.deepEqual(buildCoachRequest({ ...base, answer: " \u200b " }), { ok: false, reason: "empty" });
  const built = buildCoachRequest({ ...base, note: Array(80).fill("une remarque").join(" · ") });
  assert.ok(built.ok);
  assert.ok(built.request.note.length <= COACH_LIMITS.note);
  assert.ok(built.request.note.endsWith("une remarque"));
});

test("formulas keep their source, drawings become words, invisible characters go", () => {
  const built = buildCoachRequest({
    ...base,
    question: "Formule\n: $\\dfrac{f}{L}$",
    note: "[[fig:cloche]] `=SUM(plage)`",
    answer: "bien\u200ftôt\u0007"
  });
  assert.ok(built.ok);
  assert.equal(built.request.question, "Formule : $\\dfrac{f}{L}$");
  assert.ok(!built.request.note.includes("[[fig"));
  assert.ok(built.request.note.endsWith("`=SUM(plage)`"));
  assert.equal(built.request.answer, "bientôt");
});

test("« acceptable » is never offered on a multiple-choice question", () => {
  assert.deepEqual(verdictsFor(true), ["erreur", "acceptable", "rien"]);
  assert.deepEqual(verdictsFor(false), ["erreur", "rien"]);
  assert.match(coachInstruction(true), /acceptable/);
  assert.doesNotMatch(coachInstruction(false), /acceptable/);
});
