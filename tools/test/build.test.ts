import assert from "node:assert/strict";
import { test } from "node:test";
import type { Metafile } from "esbuild";
import { assertDeclaredModules, testStructureName } from "../lib/build.ts";
import { runHint } from "../lib/pm.ts";
import { config, manifests } from "./helpers.ts";

const meta = (...externals: string[]): Metafile => ({
  inputs: {
    "src/main.ts": { bytes: 1, imports: externals.map((path) => ({ path, kind: "import-statement", external: true })) },
  },
  outputs: {},
});

test("assertDeclaredModules passes when every native import is declared", () => {
  assert.doesNotThrow(() => assertDeclaredModules(meta("@minecraft/server"), manifests().bp, "src"));
});

test("assertDeclaredModules names the missing module", () => {
  assert.throws(
    () => assertDeclaredModules(meta("@minecraft/server", "@minecraft/server-ui"), manifests().bp, "src/main.ts"),
    /src\/main.ts imports @minecraft\/server-ui but its manifest.json does not list it/,
  );
});

test("testStructureName is namespaced", () => assert.equal(testStructureName(config), "myaddon_test:arena"));

test("runHint always uses `run` (pnpm built-ins clash with script names)", () => {
  assert.equal(runHint("deploy", "pnpm"), "pnpm run deploy");
  assert.equal(runHint("dev", "npm"), "npm run dev");
});
