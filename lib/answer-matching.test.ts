import test from "node:test";
import assert from "node:assert/strict";
import {
  checkAnswer,
  diffAnswer,
  diffWords,
  foldAnswer,
  getAcceptedAnswers,
  synonymSegments,
  levenshtein
} from "./answer-matching.ts";

test("foldAnswer strips accents and niqqud", () => {
  assert.equal(foldAnswer("deja"), foldAnswer("déjà"));
  assert.equal(foldAnswer("déjà"), "deja");
  assert.equal(foldAnswer("בָּיִת"), "בית");
});

test("foldAnswer strips terminal punctuation at the edges only", () => {
  assert.equal(foldAnswer("hello!"), "hello");
  assert.equal(foldAnswer("…hello ?! "), "hello");
  // Internal separators survive the fold (alternatives handle them).
  assert.equal(foldAnswer("a, b"), "a, b");
});

test("foldAnswer collapses whitespace and lowercases", () => {
  assert.equal(foldAnswer("  HeLLo   World  "), "hello world");
  assert.equal(foldAnswer("a\t b\n c"), "a b c");
});

test("foldAnswer strips quotes, geresh, and gershayim anywhere", () => {
  assert.equal(foldAnswer('חו"ל'), "חול");
  assert.equal(foldAnswer("חו״ל"), "חול");
  assert.equal(foldAnswer("ג׳ורג׳"), "גורג");
  assert.equal(foldAnswer("l'eau"), "leau");
});

test("getAcceptedAnswers builds synonym and parenthetical variants", () => {
  assert.deepEqual(getAcceptedAnswers("בטן, כרס"), ["בטן, כרס", "בטן", "כרס"]);
  assert.deepEqual(getAcceptedAnswers('קיצור (ר"ת)'), ['קיצור (ר"ת)', "קיצור", 'קיצור ר"ת']);
  assert.deepEqual(getAcceptedAnswers("(se) rendre compte"), [
    "(se) rendre compte",
    "rendre compte",
    "se rendre compte"
  ]);
  assert.deepEqual(getAcceptedAnswers("a / b", ["c"]), ["a / b", "a", "b", "c"]);
});

test("each synonym of a multi-answer target is accepted", () => {
  assert.equal(checkAnswer("בטן", "בטן, כרס").verdict, "correct");
  assert.equal(checkAnswer("כרס", "בטן, כרס").verdict, "correct");
  assert.equal(checkAnswer("בטן, כרס", "בטן, כרס").verdict, "correct");
});

test("parenthetical segments are optional", () => {
  assert.equal(checkAnswer("קיצור", 'קיצור (ר"ת)').verdict, "correct");
});

test("Hebrew abbreviation quotes are ignored", () => {
  assert.equal(checkAnswer("חול", 'חו"ל').verdict, "correct");
  assert.equal(checkAnswer("חול", "חו״ל").verdict, "correct");
});

test("extra alternatives are accepted", () => {
  assert.equal(checkAnswer("belly", "בטן, כרס", ["belly"]).verdict, "correct");
});

test("levenshtein computes edit distance over code points", () => {
  assert.equal(levenshtein("kitten", "sitting"), 3);
  assert.equal(levenshtein("", "abc"), 3);
  assert.equal(levenshtein("abc", "abc"), 0);
  // Surrogate pairs count as one character.
  assert.equal(levenshtein("😀a", "a"), 1);
});

test("a one-character typo is incorrect: no typo tolerance", () => {
  assert.equal(checkAnswer("m3mrra", "m3mra").verdict, "incorrect");
  assert.equal(checkAnswer("housr", "house").verdict, "incorrect");
  assert.equal(checkAnswer("resilent", "resilient").verdict, "incorrect");
});

test("short words tolerate no typos", () => {
  assert.equal(checkAnswer("בין", "בית").verdict, "incorrect");
});

test("two misses on a five-letter word are incorrect", () => {
  assert.equal(checkAnswer("houxx", "house").verdict, "incorrect");
});

test("verdicts are only correct or incorrect", () => {
  for (const [answer, target] of [
    ["housr", "house"],
    ["house", "house"],
    ["", "house"],
    ["chat", "chien"]
  ]) {
    assert.ok(["correct", "incorrect"].includes(checkAnswer(answer, target).verdict));
  }
});

test("folding still forgives case, accents, quotes, spacing and edge punctuation", () => {
  assert.equal(checkAnswer("  CAFÉ  ", "café").verdict, "correct");
  assert.equal(checkAnswer("cafe", "Café").verdict, "correct");
  assert.equal(checkAnswer("Se  rendre compte !", "se rendre compte").verdict, "correct");
  assert.equal(checkAnswer("leau", "l'eau").verdict, "correct");
});

test("a misspelled word in a phrase is incorrect", () => {
  const result = checkAnswer("ce rendre compte", "se rendre compte");
  assert.equal(result.verdict, "incorrect");
  assert.equal(result.matchedAnswer, "se rendre compte");
  assert.equal(result.distance, 1);
});

test("matchedAnswer prefers the variant with the fewest word edits", () => {
  // "despite" is as close by characters, but "in spite of" is one word away.
  assert.equal(checkAnswer("in spite", "in spite of / despite").matchedAnswer, "in spite of");
  assert.equal(
    checkAnswer("ce rendre compte", "se rendre compte, réaliser").matchedAnswer,
    "se rendre compte"
  );
});

test("checkAnswer reports matchedAnswer and distance", () => {
  const exact = checkAnswer("Café!", "café");
  assert.equal(exact.verdict, "correct");
  assert.equal(exact.matchedAnswer, "café");
  assert.equal(exact.distance, 0);

  const typo = checkAnswer("housr", "house");
  assert.equal(typo.verdict, "incorrect");
  assert.equal(typo.matchedAnswer, "house");
  assert.equal(typo.distance, 1);

  const miss = checkAnswer("xxxxx", "בטן, כרס");
  assert.equal(miss.verdict, "incorrect");
  assert.ok(["בטן, כרס", "בטן", "כרס"].includes(miss.matchedAnswer));
  assert.ok(miss.distance > 1);
});

test("diffAnswer marks a single-character substitution", () => {
  assert.deepEqual(diffAnswer("hoase", "house"), [
    { char: "h", kind: "match" },
    { char: "o", kind: "match" },
    { char: "a", kind: "wrong" },
    { char: "s", kind: "match" },
    { char: "e", kind: "match" }
  ]);
});

test("diffAnswer marks missing and extra characters", () => {
  assert.deepEqual(diffAnswer("hose", "house"), [
    { char: "h", kind: "match" },
    { char: "o", kind: "match" },
    { char: "u", kind: "missing" },
    { char: "s", kind: "match" },
    { char: "e", kind: "match" }
  ]);

  const extra = diffAnswer("houuse", "house");
  assert.equal(extra.filter((segment) => segment.kind === "extra").length, 1);
  assert.equal(extra.filter((segment) => segment.kind === "match").length, 5);
});

test("diffAnswer renders raw characters but aligns on folded text", () => {
  // Accents never count as mistakes, and the raw character is kept for display.
  const segments = diffAnswer("déjà", "deju");
  assert.deepEqual(
    segments.map((segment) => segment.kind),
    ["match", "match", "match", "wrong"]
  );
  assert.equal(segments[1].char, "é");
});

test("foldAnswer folds Hebrew final letters to their regular forms", () => {
  assert.equal(foldAnswer("שלום"), foldAnswer("שלומ"));
  assert.equal(foldAnswer("ךםןףץ"), "כמנפצ");
});

test("checkAnswer ignores final vs regular Hebrew letter forms", () => {
  assert.equal(checkAnswer("שלומ", "שלום").verdict, "correct");
  assert.equal(checkAnswer("שלום", "שלומ").verdict, "correct");
  // The final letter must not hide a real difference.
  assert.equal(checkAnswer("שלוב", "שלום").verdict, "incorrect");
  assert.equal(checkAnswer("שבת", "שלום").verdict, "incorrect");
  assert.equal(checkAnswer("מלכ", "מלך").verdict, "correct");
});

test("diffAnswer does not flag a final letter typed in its regular form", () => {
  const segments = diffAnswer("שלומ", "שלום");
  assert.ok(segments.every((segment) => segment.kind === "match"));
  // Raw characters are kept for display.
  assert.equal(segments[3].char, "מ");
});

test("Hebrew final-letter folding leaves Latin matching unchanged", () => {
  assert.equal(foldAnswer("Café, ÉTÉ"), "cafe, ete");
  assert.equal(checkAnswer("maison", "maison").verdict, "correct");
  assert.equal(checkAnswer("maisom", "maison").verdict, "incorrect");
  assert.equal(checkAnswer("chat", "chien").verdict, "incorrect");
});

test("diffWords marks the misspelled word and matches the rest", () => {
  const diff = diffWords("ce rendre compte", "se rendre compte");
  assert.deepEqual(
    diff.map((entry) => entry.kind),
    ["misspelled", "match", "match"]
  );
  const first = diff[0];
  assert.equal(first.kind, "misspelled");
  if (first.kind === "misspelled") {
    assert.equal(first.user, "ce");
    assert.equal(first.expected, "se");
    assert.deepEqual(first.chars, diffAnswer("ce", "se"));
  }
  assert.deepEqual(diff[1], { kind: "match", user: "rendre", expected: "rendre" });
});

test("diffWords reports a missing word", () => {
  assert.deepEqual(diffWords("in spite", "in spite of"), [
    { kind: "match", user: "in", expected: "in" },
    { kind: "match", user: "spite", expected: "spite" },
    { kind: "missing", expected: "of" }
  ]);
});

test("diffWords handles a reordered phrase", () => {
  assert.deepEqual(diffWords("compte se rendre", "se rendre compte"), [
    { kind: "extra", user: "compte" },
    { kind: "match", user: "se", expected: "se" },
    { kind: "match", user: "rendre", expected: "rendre" },
    { kind: "missing", expected: "compte" }
  ]);
});

test("diffWords reports an extra word", () => {
  assert.deepEqual(diffWords("se rendre bien compte", "se rendre compte"), [
    { kind: "match", user: "se", expected: "se" },
    { kind: "match", user: "rendre", expected: "rendre" },
    { kind: "extra", user: "bien" },
    { kind: "match", user: "compte", expected: "compte" }
  ]);
});

test("diffWords marks a completely different word as wrong", () => {
  assert.deepEqual(diffWords("chat", "chien"), [
    { kind: "wrong", user: "chat", expected: "chien" }
  ]);
  assert.deepEqual(diffWords("se rendre maison", "se rendre compte").map((e) => e.kind), [
    "match",
    "match",
    "wrong"
  ]);
});

test("diffWords on a single misspelled word carries diffAnswer's segments", () => {
  const diff = diffWords("resilent", "resilient");
  assert.equal(diff.length, 1);
  const [entry] = diff;
  assert.equal(entry.kind, "misspelled");
  if (entry.kind === "misspelled") {
    assert.equal(entry.user, "resilent");
    assert.equal(entry.expected, "resilient");
    assert.deepEqual(entry.chars, diffAnswer("resilent", "resilient"));
  }
});

test("diffWords on an empty answer marks every expected word missing", () => {
  assert.deepEqual(diffWords("", "se rendre compte"), [
    { kind: "missing", expected: "se" },
    { kind: "missing", expected: "rendre" },
    { kind: "missing", expected: "compte" }
  ]);
  assert.deepEqual(diffWords("   ", "house"), [{ kind: "missing", expected: "house" }]);
});

test("diffWords aligns on folded words but keeps the raw forms", () => {
  assert.deepEqual(diffWords("DÉJÀ  vu!", "déjà vu"), [
    { kind: "match", user: "DÉJÀ", expected: "déjà" },
    { kind: "match", user: "vu", expected: "vu" }
  ]);
  // Inner quotes and Hebrew final letters are display-only.
  assert.deepEqual(diffWords("l'eau", "leau"), [
    { kind: "match", user: "l'eau", expected: "leau" }
  ]);
  assert.deepEqual(diffWords("שלומ", "שלום"), [
    { kind: "match", user: "שלומ", expected: "שלום" }
  ]);
  // A decomposed accent at the end of a word stays attached to it.
  assert.equal(diffWords("cafe\u0301", "café")[0].kind, "match");
  assert.deepEqual(diffWords("cafe\u0301", "café")[0], {
    kind: "match",
    user: "cafe\u0301",
    expected: "café"
  });
});

test("diffWords pairs a typo with its closest word", () => {
  // "rendr" is closer to "rendre" than to "se": paired, not missing + extra.
  assert.deepEqual(diffWords("rendr compte", "se rendre compte").map((e) => e.kind), [
    "missing",
    "misspelled",
    "match"
  ]);
});

test("diffWords lists extra words when nothing is expected", () => {
  assert.deepEqual(diffWords("house", ""), [{ kind: "extra", user: "house" }]);
});

test("diffWords ignores punctuation attached to a word", () => {
  assert.deepEqual(diffWords("hello, world", "hello world"), [
    { kind: "match", user: "hello,", expected: "hello" },
    { kind: "match", user: "world", expected: "world" }
  ]);
  assert.deepEqual(diffWords("l'eau!", "l'eau"), [
    { kind: "match", user: "l'eau", expected: "l'eau" }
  ]);
  assert.deepEqual(diffWords("l'eau! froide", "l'eau froide"), [
    { kind: "match", user: "l'eau!", expected: "l'eau" },
    { kind: "match", user: "froide", expected: "froide" }
  ]);
  // A token made only of punctuation is not a word.
  assert.deepEqual(diffWords("hello , world", "hello world").map((e) => e.kind), [
    "match",
    "match"
  ]);
  // A real misspelling next to punctuation still shows, without the comma.
  const [entry] = diffWords("helo,", "hello");
  assert.equal(entry.kind, "misspelled");
  if (entry.kind === "misspelled") {
    assert.deepEqual(entry.chars, diffAnswer("helo", "hello"));
  }
});

test("checkAnswer and diffWords agree on word-edge punctuation", () => {
  assert.equal(checkAnswer("hello, world", "hello world").verdict, "correct");
  assert.equal(checkAnswer("hello world", "hello, world").verdict, "correct");
  assert.equal(checkAnswer("hello , world", "hello world").verdict, "correct");
  assert.equal(checkAnswer("l'eau!", "l'eau").verdict, "correct");
  // Inner punctuation is still spelling.
  assert.equal(checkAnswer("rendre-compte", "rendre compte").verdict, "incorrect");
});

test("a parenthetical's content may be typed without the brackets", () => {
  assert.equal(checkAnswer("se rendre compte", "(se) rendre compte").verdict, "correct");
  assert.equal(checkAnswer("rendre compte", "(se) rendre compte").verdict, "correct");
  assert.equal(checkAnswer("comptes", "compte(s)").verdict, "correct");
  assert.equal(checkAnswer("compte", "compte(s)").verdict, "correct");
});

test("matchedAnswer never shows literal parentheses when a bracket-free variant is as close", () => {
  for (const answer of ["rendre compt", "se rendre compt", "ce rendre compte", ""]) {
    const result = checkAnswer(answer, "(se) rendre compte");
    assert.equal(result.verdict, "incorrect");
    assert.ok(!/[()]/.test(result.matchedAnswer), `${answer} -> ${result.matchedAnswer}`);
    const diff = diffWords(answer, result.matchedAnswer);
    assert.ok(
      diff.every((entry) => !("expected" in entry) || !entry.expected.includes("(")),
      `${answer} -> ${JSON.stringify(diff)}`
    );
  }
  assert.equal(checkAnswer("rendre compt", "(se) rendre compte").matchedAnswer, "rendre compte");
});

test("the closest variant is a single synonym, never the whole list of synonyms", () => {
  const result = checkAnswer("impact efet", "impact, effet");
  assert.equal(result.verdict, "incorrect");
  assert.ok(!/[,;/]/.test(result.matchedAnswer), result.matchedAnswer);

  const slash = checkAnswer("bonjour salu", "bonjour / salut");
  assert.ok(!/[,;/]/.test(slash.matchedAnswer), slash.matchedAnswer);

  // The full list still counts as an exact answer.
  assert.equal(checkAnswer("impact, effet", "impact, effet").verdict, "correct");
});

test("checkAnswer treats the Hebrew maqaf and other dashes as a hyphen", () => {
  assert.equal(foldAnswer("א־סימטרית"), foldAnswer("א-סימטרית"));
  assert.equal(checkAnswer("חוק דה־מורגן", "חוק דה-מורגן").verdict, "correct");
  assert.equal(checkAnswer("Jean–Paul", "Jean-Paul").verdict, "correct");
  // Not a free pass: the hyphen still has to be there.
  assert.equal(checkAnswer("אסימטרית", "א-סימטרית").verdict, "incorrect");
});

test("a definition with commas is one answer, never a list of fragments", () => {
  const target = "Bien normal : le revenu monte, la demande monte";
  assert.equal(checkAnswer("Bien normal", target).verdict, "incorrect");
  assert.equal(checkAnswer("la demande monte", target).verdict, "incorrect");
  assert.equal(checkAnswer("bien normal : le revenu monte, la demande monte", target).verdict, "correct");
  const sentence =
    "Enregistrement comptable distinct établi pour chaque opération commerciale, composé d'un côté Débit et d'un côté Crédit";
  assert.equal(checkAnswer("composé d'un côté Débit et d'un côté Crédit", sentence).verdict, "incorrect");
  assert.deepEqual(synonymSegments(sentence), [sentence]);
});

test("short synonyms and term variants are still split", () => {
  assert.deepEqual(synonymSegments("capacité, aptitude"), ["capacité", " aptitude"]);
  assert.equal(checkAnswer("à la différence de", "contrairement à, à la différence de").verdict, "correct");
  assert.equal(checkAnswer("עקרון הכפל", "עיקרון הכפל / עקרון הכפל").verdict, "correct");
  assert.equal(
    checkAnswer("SAB", 'פרסום חשבונאי של סגל הרשות לניירות ערך בארה"ב / SAB').verdict,
    "correct"
  );
});

test("separators inside parentheses or a date never split", () => {
  const target = "Compte toutes les cellules non vides (nombres, textes, symboles).";
  assert.equal(checkAnswer("textes", target).verdict, "incorrect");
  assert.equal(checkAnswer("Compte toutes les cellules non vides", target).verdict, "correct");
  const dated = "Normes publiées par l'organisme indépendant créé en 4/97 par accord";
  assert.deepEqual(synonymSegments(dated), [dated]);
});

test("separators inside math, code or a drawing never split", () => {
  assert.deepEqual(synonymSegments("$Cov(X,Y)$"), ["$Cov(X,Y)$"]);
  assert.deepEqual(synonymSegments("`=SUMIF(plage; critère)`"), ["`=SUMIF(plage; critère)`"]);
  assert.deepEqual(synonymSegments("[[T:מלאי|4,000|—|4,000 (חובה)]]"), ["[[T:מלאי|4,000|—|4,000 (חובה)]]"]);
});

test("a parenthetical's commas never become synonyms, even unwrapped", () => {
  const target = "réaliser (un rêve, un objectif)";
  assert.equal(checkAnswer("un objectif", target).verdict, "incorrect");
  assert.equal(checkAnswer("réaliser", target).verdict, "correct");
  assert.equal(checkAnswer("réaliser un rêve, un objectif", target).verdict, "correct");
  assert.equal(checkAnswer("pourtant", "bien que ; pourtant (en fin de phrase)").verdict, "correct");
});

test("empty pieces and a lone dollar do not block a short synonym list", () => {
  assert.equal(checkAnswer("impact", "impact, effet,").verdict, "correct");
  assert.equal(checkAnswer("coût", "prix 10 $, coût").verdict, "correct");
});
