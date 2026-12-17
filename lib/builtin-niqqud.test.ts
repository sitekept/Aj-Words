// The real vowel points against the real bundle: a card added or edited
// without its points fails here, with the words to write.
import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./niqqud-data.json" with { type: "json" };
import { builtinNiqqud, builtinTexts } from "./builtin-niqqud.ts";
import { hebrewWordsOf, stripNiqqud, type NiqqudData } from "./niqqud.ts";

const { words, texts } = data as NiqqudData;
const bundled = [...new Set(builtinTexts())];

const isAbbreviation = (word: string) => word.length === 1 || /["'׳״]/.test(word);
/** An ending quoted alone (« -ים »): the letter that carries its vowel is not there. */
const BARE_ENDINGS = new Set(["ים", "ית"]);

test("every Hebrew word of the French version has its vowels", () => {
  const missing = new Set(
    bundled.flatMap((text) =>
      hebrewWordsOf(text).filter((word, rank) => !(texts[text]?.[rank] ?? words[word]))
    )
  );
  assert.deepEqual([...missing], []);
});

test("points only: the letters are those of the card", () => {
  for (const [word, pointed] of Object.entries(words)) {
    assert.equal(stripNiqqud(pointed), word);
    assert.equal(pointed, pointed.normalize("NFC"));
    if (!isAbbreviation(word) && !BARE_ENDINGS.has(word)) {
      assert.notEqual(pointed, word, `${word} has no points`);
    }
  }
  for (const text of bundled) {
    assert.equal(stripNiqqud(builtinNiqqud.pointed(text)), text);
  }
});

test("every shin has its dot", () => {
  const all = [...Object.values(words), ...Object.values(texts).flatMap((ranks) => Object.values(ranks))];
  const undotted = all.filter(
    (word) => stripNiqqud(word) !== word && /ש(?![ְ-ּ]*[ׁׂ])/.test(word)
  );
  assert.deepEqual(undotted, []);
});

test("no stale entry: exceptions point at real words, every word is used", () => {
  const known = new Set(bundled);
  const used = new Set(bundled.flatMap(hebrewWordsOf));
  for (const [text, ranks] of Object.entries(texts)) {
    assert.ok(known.has(text), `« ${text} » is not in the bundle`);
    const own = hebrewWordsOf(text);
    for (const [rank, pointed] of Object.entries(ranks)) {
      assert.equal(stripNiqqud(pointed), own[Number(rank)], text);
      assert.notEqual(pointed, words[own[Number(rank)]], `useless exception in « ${text} »`);
    }
  }
  assert.deepEqual(Object.keys(words).filter((word) => !used.has(word)), []);
});
