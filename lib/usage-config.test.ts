import test from "node:test";
import assert from "node:assert/strict";

import { usageEndpoint } from "./usage-config.ts";

const ON = { analytics: "1", url: "https://abc.supabase.co/", key: "k" };

test("usageEndpoint is null unless analytics is exactly \"1\"", () => {
  assert.equal(usageEndpoint({ ...ON, analytics: undefined }), null);
  assert.equal(usageEndpoint({ ...ON, analytics: "" }), null);
  assert.equal(usageEndpoint({ ...ON, analytics: "0" }), null);
  assert.equal(usageEndpoint({ ...ON, analytics: "true" }), null);
});

test("usageEndpoint is null when the url or the key is missing or empty", () => {
  assert.equal(usageEndpoint({ ...ON, url: undefined }), null);
  assert.equal(usageEndpoint({ ...ON, url: "" }), null);
  assert.equal(usageEndpoint({ ...ON, key: undefined }), null);
  assert.equal(usageEndpoint({ ...ON, key: "" }), null);
  assert.equal(usageEndpoint({ ...ON, key: "   " }), null);
  assert.equal(usageEndpoint({}), null);
});

test("usageEndpoint is null when the url does not parse or is not https", () => {
  assert.equal(usageEndpoint({ ...ON, url: "not a url" }), null);
  assert.equal(usageEndpoint({ ...ON, url: "abc.supabase.co" }), null);
  assert.equal(usageEndpoint({ ...ON, url: "http://abc.supabase.co/" }), null);
  assert.equal(usageEndpoint({ ...ON, url: "ftp://abc.supabase.co/" }), null);
});

test("usageEndpoint targets the usage_events table at the url's origin", () => {
  assert.deepEqual(usageEndpoint(ON), {
    url: "https://abc.supabase.co/rest/v1/usage_events",
    key: "k"
  });
  assert.deepEqual(
    usageEndpoint({ ...ON, url: "https://abc.supabase.co/some/path" }),
    { url: "https://abc.supabase.co/rest/v1/usage_events", key: "k" }
  );
});
