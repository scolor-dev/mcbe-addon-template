import assert from "node:assert/strict";
import { test } from "node:test";
import { slugify, toNamespace, validate } from "../commands/setup.ts";

test("slugify", () => {
  assert.equal(slugify("Cool Tools!"), "cool-tools");
  assert.equal(slugify("  --My__Addon v2 "), "my-addon-v2");
  assert.equal(slugify("日本語"), "my-addon");
});

test("toNamespace", () => {
  assert.equal(toNamespace("cool-tools"), "cooltools");
  assert.equal(toNamespace("2fast"), "fast");
  assert.equal(toNamespace("minecraft"), "myaddon");
  assert.equal(toNamespace("a".repeat(40)).length, 16);
});

test("validate", () => {
  assert.equal(validate.name("my-addon_2"), undefined);
  assert.ok(validate.name("My Addon"));
  assert.equal(validate.namespace("my_ns"), undefined);
  assert.ok(validate.namespace("minecraft"));
  assert.ok(validate.namespace("_ns"));
});
