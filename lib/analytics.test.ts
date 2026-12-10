import assert from "node:assert/strict";
import { test } from "node:test";
import { stripUrlForAnalytics } from "./analytics.ts";

test("drops the query string and the fragment", () => {
  assert.equal(
    stripUrlForAnalytics("https://aj.example/?list=amirnet-mots-1#pair=ABC"),
    "https://aj.example/"
  );
});

test("keeps origin and path", () => {
  assert.equal(stripUrlForAnalytics("https://aj.example/a/b"), "https://aj.example/a/b");
});

test("returns an unparsable value unchanged", () => {
  assert.equal(stripUrlForAnalytics("not a url"), "not a url");
});
