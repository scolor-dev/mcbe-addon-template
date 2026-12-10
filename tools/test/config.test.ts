import assert from "node:assert/strict";
import { test } from "node:test";
import { validateConfig } from "../lib/config.ts";
import { config } from "./helpers.ts";

test("accepts a valid config", () => assert.deepEqual(validateConfig(config), []));

test("rejects bad names, namespaces and versions", () => {
  const problems = validateConfig({
    name: "My Addon",
    namespace: "minecraft",
    minecraftVersion: "1.26",
    bds: { version: "1.26.70" },
  }).join("\n");
  assert.match(problems, /name must match/);
  assert.match(problems, /must not be "minecraft"/);
  assert.match(problems, /minecraftVersion/);
  assert.match(problems, /bds.version/);
});

test("namespace must start with a letter", () => {
  assert.match(validateConfig({ ...config, namespace: "1abc" }).join(), /namespace must match/);
});
