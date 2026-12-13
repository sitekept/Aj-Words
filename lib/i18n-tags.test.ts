import test from "node:test";
import assert from "node:assert/strict";
import { parseTaggedText, stripTags } from "./i18n/tags.ts";

// The numbered-tag convention of the dictionary (lib/i18n/tags.ts): one
// sentence, its inline elements marked `<1>…</1>` or `<1/>`.

test("a text without tags is one string", () => {
  assert.deepEqual(parseTaggedText("Bonjour !"), ["Bonjour !"]);
  assert.deepEqual(parseTaggedText(""), []);
});

test("several tags, in order, with the text between them", () => {
  assert.deepEqual(parseTaggedText("Touche <1>Partager</1> puis <2>Ajouter</2>."), [
    "Touche ",
    { tag: "1", children: ["Partager"] },
    " puis ",
    { tag: "2", children: ["Ajouter"] },
    "."
  ]);
});

test("a tag with no content (an icon), and the same tag used twice", () => {
  assert.deepEqual(parseTaggedText("<1/> Partager, <2>là</2>, <1/>"), [
    { tag: "1", children: [] },
    " Partager, ",
    { tag: "2", children: ["là"] },
    ", ",
    { tag: "1", children: [] }
  ]);
});

test("tags nest", () => {
  assert.deepEqual(parseTaggedText("<1>a <2>b</2> c</1>"), [
    { tag: "1", children: ["a ", { tag: "2", children: ["b"] }, " c"] }
  ]);
});

test("an unknown tag is left as text", () => {
  // Not a numbered tag.
  assert.deepEqual(parseTaggedText("a <b>gras</b> c"), ["a <b>gras</b> c"]);
  // A number the caller does not render.
  assert.deepEqual(parseTaggedText("a <1>x</1> <3>y</3>", ["1"]), [
    "a ",
    { tag: "1", children: ["x"] },
    " <3>y</3>"
  ]);
  assert.deepEqual(parseTaggedText("<2/> icône", ["1"]), ["<2/> icône"]);
});

test("an opening tag never closed, or a stray closing tag, stays text", () => {
  assert.deepEqual(parseTaggedText("a <1>b"), ["a <1>b"]);
  assert.deepEqual(parseTaggedText("a </1> b"), ["a </1> b"]);
  assert.deepEqual(parseTaggedText("<1>a <2>b</1>"), [{ tag: "1", children: ["a <2>b"] }]);
  assert.deepEqual(parseTaggedText("<1>a <2/> b"), ["<1>a ", { tag: "2", children: [] }, " b"]);
  assert.deepEqual(parseTaggedText("a <1/ b </1/>"), ["a <1/ b </1/>"]);
});

test("stripTags keeps the words and drops the markup", () => {
  assert.equal(stripTags("<1>Tes listes sont intactes.</1> Elles…"), "Tes listes sont intactes. Elles…");
  assert.equal(stripTags("<1/> Partager <3>x</3>", ["1"]), " Partager <3>x</3>");
});
