import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHOICE_OPTION_COUNT,
  answerFor,
  answerRequiresChoice,
  authoredDistractors,
  isVerdictItem,
  buildOptions,
  canUseChoice,
  canUseClozeChoice,
  countDistinctAnswers,
  gradedAnswerFor,
  hasAuthoredOptions,
  isRestatementItem,
  listSupportsChoice,
  savedOptionsMatchCard,
  similarityScore,
  supportsChoice
} from "./quiz-options.ts";
import { RELATION_TAGS, sharesRelationTag } from "./relation-tags.ts";
import type { QuizDirection, VocabularyItem } from "../types/vocabulary.ts";

const makeItem = (
  id: string,
  word: string,
  translation: string,
  tags?: string[],
  distractors?: string[]
): VocabularyItem => ({
  id,
  word,
  translation,
  ...(tags ? { tags } : {}),
  ...(distractors ? { distractors } : {}),
  status: "new",
  attempts: 0,
  correctCount: 0,
  wrongCount: 0,
  correctStreak: 0,
  wrongStreak: 0,
  box: 0,
  dueAt: "2026-07-21T00:00:00.000Z",
  createdAt: "2026-07-21T00:00:00.000Z",
  updatedAt: "2026-07-21T00:00:00.000Z"
});

/** Deterministic stand-in for the Fisher-Yates shuffle. */
const identity = <T,>(values: T[]): T[] => [...values];

const optionsFor = (
  items: VocabularyItem[],
  index: number,
  direction: QuizDirection = "forward"
) => buildOptions(items[index], items, direction, identity);

test("returns four distinct options when four distinct answers exist", () => {
  const items = [
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    makeItem("4", "fish", "poisson")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.equal(new Set(options).size, CHOICE_OPTION_COUNT);
  assert.ok(options.includes("chat"));
});

// The regression this module exists for: a distractor equal to the correct
// answer used to survive the draw and get absorbed by the final dedupe,
// leaving three options. "Ou" and "Habiter" really are duplicated in the
// bundled Mots Darija list.
test("still fills four options when another card shares the correct answer", () => {
  const items = [
    makeItem("1", "w-a", "Ou"),
    makeItem("2", "w-b", "Ou"),
    makeItem("3", "w-c", "Habiter"),
    makeItem("4", "w-d", "Manger"),
    makeItem("5", "w-e", "Boire")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.equal(new Set(options).size, CHOICE_OPTION_COUNT);
  assert.equal(options.filter((option) => option === "Ou").length, 1);
});

test("treats answers differing only by case or accent as one option", () => {
  const items = [
    makeItem("1", "w-a", "déjà"),
    makeItem("2", "w-b", "Deja"),
    makeItem("3", "w-c", "encore"),
    makeItem("4", "w-d", "toujours"),
    makeItem("5", "w-e", "jamais")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  // "Deja" folds onto "déjà": showing both would offer two correct answers.
  assert.ok(!options.includes("Deja"));
});

test("degrades to the distinct answers available instead of padding", () => {
  const items = [
    makeItem("1", "w-a", "alpha"),
    makeItem("2", "w-b", "beta"),
    makeItem("3", "w-c", "beta")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, 2);
  assert.equal(new Set(options).size, 2);
  assert.ok(options.includes("alpha"));
});

test("draws distractors from the graded side of the requested direction", () => {
  const items = [
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    makeItem("4", "fish", "poisson")
  ];

  const forward = optionsFor(items, 0, "forward");
  const reverse = optionsFor(items, 0, "reverse");

  assert.ok(forward.every((option) => option !== "dog"));
  assert.ok(reverse.includes("cat"));
  assert.ok(reverse.every((option) => option !== "chien"));
});

test("keeps Hebrew distractors for a Hebrew answer over Latin ones", () => {
  const items = [
    makeItem("1", "connection", "קשר"),
    makeItem("2", "b", "קשה"),
    makeItem("3", "c", "קשת"),
    makeItem("4", "d", "בטן"),
    makeItem("5", "e", "a very long english sentence here"),
    makeItem("6", "f", "another lengthy english phrase"),
    makeItem("7", "g", "yet more english filler text")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  // Same-script, near-identical Hebrew words outrank the long English ones.
  assert.ok(options.includes("קשה"));
  assert.ok(options.includes("קשת"));
});

test("similarityScore ranks near-misses above unrelated answers", () => {
  assert.ok(
    similarityScore("chanter", "chanteur") > similarityScore("chanter", "kayak")
  );
  // Same script beats a cross-script match of comparable length.
  assert.ok(similarityScore("קשר", "בטן") > similarityScore("קשר", "cat"));
});

test("similarityScore ignores accents and quotes, like the answer checker", () => {
  assert.equal(similarityScore("déjà", "deja"), similarityScore("deja", "deja"));
});

test("countDistinctAnswers counts folded answers, not cards", () => {
  const items = [
    makeItem("1", "w-a", "Ou"),
    makeItem("2", "w-b", "ou"),
    makeItem("3", "w-c", "Habiter")
  ];

  assert.equal(countDistinctAnswers(items, "forward"), 2);
  assert.equal(countDistinctAnswers(items, "reverse"), 3);
});

// Four cards are not four options: the old item-count guard offered a choice
// question this list cannot actually fill.
test("canUseChoice requires four distinct answers, not four cards", () => {
  const items = [
    makeItem("1", "w-a", "alpha"),
    makeItem("2", "w-b", "beta"),
    makeItem("3", "w-c", "beta"),
    makeItem("4", "w-d", "gamma")
  ];

  assert.equal(canUseChoice(items, "forward"), false);
  // Same cards, other direction: four distinct words, so choice works.
  assert.equal(canUseChoice(items, "reverse"), true);
});

test("answerFor picks the side the direction grades", () => {
  const item = makeItem("1", "cat", "chat");
  assert.equal(answerFor(item, "forward"), "chat");
  assert.equal(answerFor(item, "reverse"), "cat");
});

test("skips blank answers rather than offering an empty option", () => {
  const items = [
    makeItem("1", "w-a", "alpha"),
    makeItem("2", "w-b", ""),
    makeItem("3", "w-c", "   "),
    makeItem("4", "w-d", "beta"),
    makeItem("5", "w-e", "gamma"),
    makeItem("6", "w-f", "delta")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.ok(options.every((option) => option.trim().length > 0));
});

// --- Gap-fill (cloze) cards as multiple choice -------------------------------

const cloze = (id: string, word: string, sentence: string) =>
  makeItem(id, word, sentence);

test("a cloze card's options are other cards' words, never sentences", () => {
  const items = [
    cloze("1", "reluctant", "She was ____ to admit her mistake."),
    cloze("2", "abundant", "Water is ____ in this region."),
    cloze("3", "obscure", "The meaning of the poem remains ____."),
    cloze("4", "candid", "He gave a ____ answer."),
    makeItem("5", "rigid", "rigide")
  ];

  for (const direction of ["forward", "reverse"] as const) {
    const options = optionsFor(items, 0, direction);
    assert.equal(options.length, CHOICE_OPTION_COUNT);
    assert.ok(options.includes("reluctant"));
    assert.ok(options.every((option) => !option.includes("____")));
    assert.ok(!options.includes("rigide"));
  }
});

test("cloze distractors prefer other cloze answers over plain words", () => {
  const items = [
    cloze("1", "reluctant", "She was ____ to admit it."),
    cloze("2", "abundant", "Water is ____ here."),
    cloze("3", "obscure", "The poem remains ____."),
    cloze("4", "candid", "He gave a ____ answer."),
    // Closer in spelling, but plain vocabulary: only a fallback.
    makeItem("5", "reluctance", "réticence"),
    makeItem("6", "reluctantly", "à contrecœur")
  ];

  const options = optionsFor(items, 0);
  assert.deepEqual(
    [...options].sort(),
    ["abundant", "candid", "obscure", "reluctant"]
  );
});

test("cloze cards top up with plain words when cloze answers run out", () => {
  const items = [
    cloze("1", "reluctant", "She was ____ to admit it."),
    cloze("2", "abundant", "Water is ____ here."),
    makeItem("3", "rigid", "rigide"),
    makeItem("4", "candid", "franc")
  ];

  assert.equal(canUseClozeChoice(items), true);
  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.ok(options.includes("abundant"));
  assert.ok(options.includes("rigid"));
});

test("cloze choice needs four distinct words across the list", () => {
  const items = [
    cloze("1", "reluctant", "She was ____ to admit it."),
    cloze("2", "abundant", "Water is ____ here."),
    cloze("3", "Abundant", "Food was ____ that year."),
    makeItem("4", "rigid", "rigide")
  ];

  assert.equal(canUseClozeChoice(items), false);
  assert.equal(supportsChoice(items[0], items, "forward"), false);
  assert.equal(canUseClozeChoice([...items, makeItem("5", "candid", "franc")]), true);
});

test("ordinary cards never get a cloze sentence as a distractor", () => {
  const items = [
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    cloze("4", "fish", "Le ____ nage."),
    cloze("5", "horse", "Le ____ galope.")
  ];

  // Three ordinary translations only: not enough for an ordinary choice.
  assert.equal(canUseChoice(items, "forward"), false);
  // The cloze cards can still be asked as choice (five distinct words).
  assert.equal(listSupportsChoice(items, "forward"), true);
  assert.equal(supportsChoice(items[0], items, "forward"), false);
  assert.equal(supportsChoice(items[3], items, "forward"), true);

  const options = optionsFor(items, 0);
  assert.ok(options.every((option) => !option.includes("____")));
});

test("listSupportsChoice is false when neither kind of card can fill four options", () => {
  const items = [
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    cloze("3", "fish", "Le ____ nage.")
  ];
  assert.equal(listSupportsChoice(items, "forward"), false);
});

// --- Logical-relation tags ---------------------------------------------------

test("a candidate sharing a relation tag is not offered while others remain", () => {
  const items = [
    makeItem("1", "nevertheless", "cependant", ["opposition"]),
    makeItem("2", "yet", "pourtant", ["Opposition "]),
    makeItem("3", "however", "toutefois", ["opposition"]),
    makeItem("4", "moreover", "de plus", ["ajout"]),
    makeItem("5", "therefore", "donc", ["conséquence"]),
    makeItem("6", "because", "parce que", ["cause"])
  ];

  for (let run = 0; run < 20; run += 1) {
    const options = buildOptions(items[0], items, "forward");
    assert.equal(options.length, CHOICE_OPTION_COUNT);
    assert.ok(!options.includes("pourtant"), "case/space-insensitive match");
    assert.ok(!options.includes("toutefois"));
  }
});

test("part-of-speech tags do not exclude a candidate", () => {
  const items = [
    makeItem("1", "w-a", "alpha", ["adjectif"]),
    makeItem("2", "w-b", "alphas", ["adjectif"]),
    makeItem("3", "w-c", "zeta", ["nom"]),
    makeItem("4", "w-d", "omega", ["verbe"]),
    makeItem("5", "w-e", "kappa", ["adverbe"])
  ];

  assert.equal(sharesRelationTag(items[0], items[1]), false);
  // Most similar candidate, same POS: still ranked first, so drawn.
  assert.ok(optionsFor(items, 0).includes("alphas"));
});

test("relation-tag exclusion falls back so four options are still shown", () => {
  const items = [
    makeItem("1", "nevertheless", "cependant", ["opposition"]),
    makeItem("2", "yet", "pourtant", ["opposition"]),
    makeItem("3", "however", "toutefois", ["opposition"]),
    makeItem("4", "moreover", "de plus", ["ajout"])
  ];

  assert.equal(canUseChoice(items, "forward"), true);
  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.ok(options.includes("de plus"));
  assert.ok(options.includes("pourtant"));
  assert.ok(options.includes("toutefois"));
});

test("relation tags also apply to cloze distractors", () => {
  const items = [
    makeItem("1", "although", "Although ____ it rained, we went out.", ["concession"]),
    makeItem("2", "even though", "____ he was tired, he kept working.", ["concession"]),
    makeItem("3", "because", "We stayed in ____ it rained.", ["cause"]),
    makeItem("4", "unless", "Don't call ____ it is urgent.", ["condition"]),
    makeItem("5", "so that", "Speak up ____ everyone hears.", ["but"])
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.ok(!options.includes("even though"));
});

test("a card with two relation tags demotes a candidate sharing either one", () => {
  const target = makeItem("1", "while", "alors que", ["opposition", "concession"]);
  const candidate = makeItem("2", "although", "bien que", ["concession"]);
  assert.equal(sharesRelationTag(target, candidate), true);
  assert.equal(sharesRelationTag(candidate, target), true);

  const items = [
    target,
    candidate,
    makeItem("3", "moreover", "de plus", ["ajout"]),
    makeItem("4", "therefore", "donc", ["conséquence"]),
    makeItem("5", "because", "parce que", ["cause"])
  ];
  for (let run = 0; run < 20; run += 1) {
    assert.ok(!buildOptions(items[0], items, "forward").includes("bien que"));
  }
});

test("RELATION_TAGS holds relations only, no part-of-speech tags", () => {
  for (const pos of ["adjectif", "verbe", "nom", "adverbe"]) {
    assert.ok(!(RELATION_TAGS as readonly string[]).includes(pos));
  }
});

// ── Authored options (hand-written distractors) ─────────────────────────

const ORIGINAL = "Despite the rain, the match went ahead.";
const RESTATED = "The match took place even though it was raining.";
const WRONG = [
  "The match was cancelled because of the rain.",
  "It rained after the match.",
  "The rain started because of the match."
];

const restatementCard = (id = "r1", distractors: string[] = WRONG) =>
  makeItem(id, RESTATED, ORIGINAL, undefined, distractors);

test("a card with three authored distractors offers exactly the answer plus them", () => {
  const card = restatementCard();
  const options = buildOptions(card, [card], "forward", identity);
  assert.deepEqual(options, [RESTATED, ...WRONG]);
});

test("authored options ignore every other card of the list", () => {
  const card = restatementCard();
  const items = [
    card,
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    makeItem("4", "fish", "poisson")
  ];
  for (const direction of ["forward", "reverse"] as const) {
    const options = buildOptions(card, items, direction, identity);
    assert.deepEqual([...options].sort(), [RESTATED, ...WRONG].sort());
  }
});

test("authored options go through the injectable shuffle", () => {
  const card = restatementCard();
  const reversed = <T,>(values: T[]): T[] => [...values].reverse();
  const options = buildOptions(card, [card], "forward", reversed);
  // The distractors are shuffled (reversed), then the four options are.
  assert.deepEqual(options, [WRONG[0], WRONG[1], WRONG[2], RESTATED]);
});

test("a card with more than three distractors shows three of them, never repeated", () => {
  const card = restatementCard("r1", [...WRONG, "Nobody watched the match."]);
  for (let run = 0; run < 20; run += 1) {
    const options = buildOptions(card, [card], "forward");
    assert.equal(options.length, CHOICE_OPTION_COUNT);
    assert.equal(new Set(options).size, CHOICE_OPTION_COUNT);
    assert.ok(options.includes(RESTATED));
  }
});

test("authoredDistractors drops blanks, duplicates and the answer itself, compared folded", () => {
  const card = makeItem("r1", "Café", "x", undefined, [
    "  thé ",
    "",
    "THE",
    "cafe",
    "lait",
    "eau"
  ]);
  assert.deepEqual(authoredDistractors(card), ["thé", "lait", "eau"]);
  assert.equal(hasAuthoredOptions(card), true);
});

test("fewer than three usable distractors are not authored options: the card behaves as before", () => {
  const items = [
    makeItem("1", "cat", "chat", undefined, ["chien", "chat"]),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    makeItem("4", "fish", "poisson")
  ];
  assert.equal(hasAuthoredOptions(items[0]), false);
  assert.equal(isRestatementItem(items[0]), false);
  assert.equal(gradedAnswerFor(items[0], "forward"), "chat");
  const options = optionsFor(items, 0);
  assert.deepEqual([...options].sort(), ["chat", "chien", "oiseau", "poisson"]);
});

test("supportsChoice is true for a card with authored options, whatever the list size", () => {
  const card = restatementCard();
  assert.equal(supportsChoice(card, [card], "forward"), true);
  assert.equal(supportsChoice(card, [card], "reverse"), true);
  assert.equal(listSupportsChoice([card], "forward"), true);
  assert.equal(canUseChoice([card], "forward"), false);
});

test("a card with authored options is graded on word, whatever the direction", () => {
  const card = restatementCard();
  assert.equal(gradedAnswerFor(card, "forward"), RESTATED);
  assert.equal(gradedAnswerFor(card, "reverse"), RESTATED);
});

test("isRestatementItem: authored options on a non-cloze card only", () => {
  assert.equal(isRestatementItem(restatementCard()), true);
  const cloze = makeItem("c1", "although", "____ it rained, we went out.", undefined, [
    "because",
    "so",
    "unless"
  ]);
  assert.equal(hasAuthoredOptions(cloze), true);
  assert.equal(isRestatementItem(cloze), false);
  assert.equal(isRestatementItem(makeItem("1", "cat", "chat")), false);
});

test("a completion card with authored options offers exactly its own options", () => {
  const cloze = makeItem("c1", "although", "____ it rained, we went out.", undefined, [
    "because",
    "so",
    "unless"
  ]);
  const items = [
    cloze,
    makeItem("c2", "however", "It was late; ____, we stayed."),
    makeItem("1", "therefore", "donc"),
    makeItem("2", "despite", "malgré")
  ];
  const options = buildOptions(cloze, items, "forward", identity);
  assert.deepEqual(options, ["although", "because", "so", "unless"]);
});

test("restatement answers are never drawn as distractors for other cards", () => {
  const items = [
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    makeItem("4", "fish", "poisson"),
    makeItem("c1", "horse", "The ____ runs."),
    restatementCard()
  ];
  for (const direction of ["forward", "reverse"] as const) {
    for (let index = 0; index < 5; index += 1) {
      const options = buildOptions(items[index], items, direction, identity);
      assert.ok(!options.includes(RESTATED), `card ${index} ${direction}`);
      assert.ok(!options.includes(ORIGINAL), `card ${index} ${direction}`);
    }
  }
});

test("restatement cards do not count towards a list's ordinary or cloze choice support", () => {
  const items = [
    makeItem("1", "cat", "chat"),
    makeItem("2", "dog", "chien"),
    makeItem("3", "bird", "oiseau"),
    restatementCard()
  ];
  assert.equal(canUseChoice(items, "forward"), false);
  assert.equal(canUseClozeChoice(items), false);
  assert.equal(supportsChoice(items[0], items, "forward"), false);
});

test("savedOptionsMatchCard accepts only the card's own authored set", () => {
  const card = restatementCard();
  assert.equal(savedOptionsMatchCard(card, [RESTATED, ...WRONG]), true);
  assert.equal(savedOptionsMatchCard(card, [WRONG[2], RESTATED, WRONG[0]]), true);
  // A distractor edited out of the card since the session was saved.
  assert.equal(
    savedOptionsMatchCard(card, [RESTATED, WRONG[0], WRONG[1], "An old distractor."]),
    false
  );
  // Cards without authored options keep their drawn options.
  assert.equal(
    savedOptionsMatchCard(makeItem("1", "cat", "chat"), ["chat", "x", "y", "z"]),
    true
  );
});

test("a candidate sharing a synonym with the answer is never a distractor", () => {
  const items = [
    makeItem("1", "characteristic", "caractéristique, trait"),
    makeItem("2", "feature", "caractéristique"),
    makeItem("3", "dog", "chien"),
    makeItem("4", "bird", "oiseau"),
    makeItem("5", "fish", "poisson")
  ];
  const options = optionsFor(items, 0);
  assert.equal(options.length, 4);
  assert.ok(!options.includes("caractéristique"), options.join(" | "));

  // And the other way round: the shorter answer never gets the longer list.
  assert.ok(!optionsFor(items, 1).includes("caractéristique, trait"));
});

// --- Rich answers (maths / code markup) -------------------------------------

test("a marked-up answer draws marked-up distractors while they remain", () => {
  const items = [
    makeItem("1", "Coût marginal", "$MC(X) = TC(X) - TC(X-1)$"),
    makeItem("2", "Coût moyen", "$AC(X) = TC(X) / X$"),
    makeItem("3", "Profit", "$\\pi = TR - TC$"),
    makeItem("4", "Compter", "`COUNTA`"),
    makeItem("5", "Marge", "marge"),
    makeItem("6", "Marché", "marché"),
    makeItem("7", "Coût", "coût")
  ];

  for (let run = 0; run < 20; run += 1) {
    const options = buildOptions(items[0], items, "forward");
    assert.equal(options.length, CHOICE_OPTION_COUNT);
    for (const plain of ["marge", "marché", "coût"]) {
      assert.ok(!options.includes(plain), `${plain} is plain: drawn only last`);
    }
  }
});

test("a plain answer draws plain distractors while they remain", () => {
  const items = [
    makeItem("1", "Coût marginal", "coût marginal"),
    makeItem("2", "Coût moyen", "coût moyen"),
    makeItem("3", "Coût fixe", "coût fixe"),
    makeItem("4", "Coût total", "coût total"),
    makeItem("5", "Formule", "$c(x) = x^2$"),
    makeItem("6", "Fonction", "`COÛT.MARGINAL`")
  ];

  for (let run = 0; run < 20; run += 1) {
    const options = buildOptions(items[0], items, "forward");
    assert.equal(options.length, CHOICE_OPTION_COUNT);
    assert.ok(!options.includes("$c(x) = x^2$"));
    assert.ok(!options.includes("`COÛT.MARGINAL`"));
  }
});

test("markup demotion falls back so four options are still shown", () => {
  const items = [
    makeItem("1", "Coût marginal", "$MC = \\Delta TC$"),
    makeItem("2", "Coût moyen", "$AC = TC / X$"),
    makeItem("3", "Marge", "marge"),
    makeItem("4", "Marché", "marché")
  ];

  const options = optionsFor(items, 0);
  assert.equal(options.length, CHOICE_OPTION_COUNT);
  assert.deepEqual(
    [...options].sort(),
    ["$AC = TC / X$", "$MC = \\Delta TC$", "marché", "marge"].sort()
  );
});

test("a relation tag still outranks markup: same-relation formulas come last", () => {
  const items = [
    makeItem("1", "a", "$x + 1$", ["opposition"]),
    makeItem("2", "b", "$x + 2$", ["opposition"]),
    makeItem("3", "c", "plain c"),
    makeItem("4", "d", "plain d"),
    makeItem("5", "e", "plain e")
  ];

  const options = optionsFor(items, 0);
  assert.ok(!options.includes("$x + 2$"));
  assert.equal(options.length, CHOICE_OPTION_COUNT);
});

test("answerRequiresChoice: a marked-up graded side, or a restatement card", () => {
  const formula = makeItem("1", "Coût marginal", "$MC(X) = TC(X) - TC(X-1)$");
  assert.equal(answerRequiresChoice(formula, "forward"), true);
  assert.equal(answerRequiresChoice(formula, "reverse"), false, "the plain word stays writable");

  const code = makeItem("2", "`COUNTA`", "Compte les cellules non vides");
  assert.equal(answerRequiresChoice(code, "reverse"), true);
  assert.equal(answerRequiresChoice(code, "forward"), false);

  const plain = makeItem("3", "cat", "chat");
  assert.equal(answerRequiresChoice(plain, "forward"), false);
  assert.equal(answerRequiresChoice(plain, "reverse"), false);

  const dollars = makeItem("4", "price", "10 $");
  assert.equal(answerRequiresChoice(dollars, "forward"), false, "a lone $ is not markup");

  const restatement = makeItem("5", "Same meaning.", "Original.", undefined, ["A.", "B.", "C."]);
  assert.equal(answerRequiresChoice(restatement, "forward"), true);
});

test("formulas differing only by case or by a comma are distinct options", () => {
  const items = [
    makeItem("a", "Écart-type", "$\\sigma$"),
    makeItem("b", "Somme", "$\\Sigma$"),
    makeItem("c", "Variable", "$X$"),
    makeItem("d", "Réalisation", "$x$"),
    makeItem("e", "Fonction de deux variables", "$f(x,y)$"),
    makeItem("f", "Autre fonction", "$f(x,z)$")
  ];
  assert.equal(countDistinctAnswers(items, "forward"), 6);
  const options = buildOptions(items[0], items, "forward", (values) => values);
  assert.equal(options.length, 4);
  assert.ok(options.includes("$\\Sigma$"), "Σ is not folded into σ");
  const withComma = buildOptions(items[4], items, "forward", (values) => values);
  assert.ok(withComma.includes("$f(x,z)$"), "a comma inside a formula is no synonym separator");
});

test("a drawing is offered among drawings before formulas or words", () => {
  const items = [
    makeItem("a", "פעמונית", "Symétrique [[fig:cloche]]"),
    makeItem("b", "זנב ימני", "Queue à droite [[fig:asym-positive]]"),
    makeItem("c", "זנב שמאלי", "Queue à gauche [[fig:asym-negative]]"),
    makeItem("d", "אחידה", "Uniforme [[fig:uniforme]]"),
    makeItem("e", "ממוצע", "$\\bar{X}$"),
    makeItem("f", "חציון", "Médiane"),
    makeItem("g", "שכיח", "Mode")
  ];
  assert.equal(answerRequiresChoice(items[0], "forward"), true);
  const options = buildOptions(items[0], items, "forward", (values) => values);
  assert.equal(options.length, 4);
  assert.ok(options.every((option) => option.includes("[[fig:")), options.join(" | "));
});

test("an authored-choice card is labelled by what it asks", async () => {
  const { authoredChoiceKind, AUTHORED_CHOICE_EYEBROWS } = await import("./quiz-options.ts");
  const course = { exam: null, section: "vocabulary" };
  assert.equal(authoredChoiceKind("ח: מזומן / ז: הון מניות", course), "entry");
  assert.equal(authoredChoiceKind("[[T:מזומנים|1 (1)|—|1 (חובה)]]", course), "taccount");
  assert.equal(authoredChoiceKind("מכירות ← עלות המכירות ← רווח גולמי", course), "order");
  assert.equal(authoredChoiceKind("Actif (נכס) · augmente en חובה · solde en חובה", course), "answer");
  // An exam list, its mock exams or a « restatement » section: a restatement.
  assert.equal(authoredChoiceKind("The results were surprising.", { exam: "amirnet", section: "restatement" }), "restatement");
  assert.equal(authoredChoiceKind("The results were surprising.", { exam: null, section: "restatement" }), "restatement");
  assert.equal(authoredChoiceKind("The results were surprising."), "restatement");
  // An exam sentence never takes a course label, even with an arrow in it.
  assert.equal(authoredChoiceKind("A → B, then C.", { exam: "yael", section: "restatement" }), "restatement");
  assert.equal(AUTHORED_CHOICE_EYEBROWS.entry, "Choisis la bonne écriture");
});

test("a verdict question carries authored options with two traps, in one language only", () => {
  const verdict = { word: "Faux", distractors: ["Vrai", "On ne peut pas savoir"] };
  assert.ok(isVerdictItem(verdict) && hasAuthoredOptions(verdict));
  assert.ok(isVerdictItem({ word: "נכון", distractors: ["לא נכון", "לא ניתן לדעת"] }));
  assert.equal(isVerdictItem({ word: "Faux", distractors: ["Vrai"] }), false);
  assert.equal(isVerdictItem({ word: "Faux", distractors: ["Vrai", "Peut-être"] }), false);
  assert.equal(isVerdictItem({ word: "Faux", distractors: ["נכון", "On ne peut pas savoir"] }), false);
  assert.equal(hasAuthoredOptions({ word: "4", distractors: ["5", "6"] }), false);
});
