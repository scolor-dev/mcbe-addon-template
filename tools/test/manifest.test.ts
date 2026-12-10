import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  diffManifests,
  installedVersion,
  syncManifests,
  toManifestModuleVersion,
  validateManifests,
} from "../lib/manifest.ts";
import { config, manifests, UUID } from "./helpers.ts";

describe("toManifestModuleVersion", () => {
  for (const [input, expected] of [
    ["2.12.0", "2.12.0"],
    ["2.13.0-beta.1.26.70-stable", "2.13.0-beta"],
    ["1.0.0-beta.1.21.60-preview.24", "1.0.0-beta"],
    ["2.5.0-rc.1.27.0-preview.20", "2.5.0-rc"],
  ] as const) {
    test(`${input} → ${expected}`, () => assert.equal(toManifestModuleVersion(input), expected));
  }
  test("rejects garbage", () => assert.throws(() => toManifestModuleVersion("latest")));
});

describe("syncManifests", () => {
  const synced = syncManifests(manifests(), config, "1.2.3");

  test("does not mutate its input", () => {
    const input = manifests();
    syncManifests(input, config, "1.2.3");
    assert.deepEqual(input, manifests());
  });

  test("writes package version to headers and modules", () => {
    for (const m of Object.values(synced)) {
      assert.equal(m.header.version, "1.2.3");
      for (const mod of m.modules) assert.equal(mod.version, "1.2.3");
    }
  });

  test("writes min_engine_version from config (string for format 3)", () => {
    for (const m of Object.values(synced)) assert.equal(m.header.min_engine_version, "1.26.70");
  });

  test("uses arrays for format_version 2", () => {
    const input = manifests();
    input.rp.format_version = 2;
    const out = syncManifests(input, config, "1.2.3");
    assert.deepEqual(out.rp.header.version, [1, 2, 3]);
    assert.deepEqual(out.rp.header.min_engine_version, [1, 26, 70]);
  });

  test("links BP → RP and TEST → BP", () => {
    assert.deepEqual(synced.bp.dependencies?.[0], { uuid: UUID.rp, version: "1.2.3" });
    assert.deepEqual(synced.test.dependencies?.[0], { uuid: UUID.bp, version: "1.2.3" });
  });

  test("updates an existing pack link instead of duplicating it", () => {
    const again = syncManifests(synced, config, "2.0.0");
    assert.equal(again.bp.dependencies?.filter((d) => "uuid" in d).length, 1);
    assert.deepEqual(again.bp.dependencies?.[0], { uuid: UUID.rp, version: "2.0.0" });
  });

  test("takes @minecraft/* versions from installed packages", () => {
    const installed = installedVersion("@minecraft/server");
    assert.ok(installed, "@minecraft/server should be installed");
    const dep = synced.bp.dependencies?.find((d) => "module_name" in d && d.module_name === "@minecraft/server");
    assert.equal(dep?.version, toManifestModuleVersion(installed));
    const gt = synced.test.dependencies?.find(
      (d) => "module_name" in d && d.module_name === "@minecraft/server-gametest",
    );
    assert.match(String(gt?.version), /^\d+\.\d+\.\d+-beta$/);
  });

  test("is idempotent", () => {
    assert.deepEqual(diffManifests(synced, syncManifests(synced, config, "1.2.3")), []);
  });

  test("diffManifests lists changed files", () => {
    assert.equal(diffManifests(manifests(), synced).length, 3);
  });
});

describe("validateManifests", () => {
  test("accepts valid manifests", () => {
    assert.deepEqual(validateManifests(syncManifests(manifests(), config, "1.0.0")), []);
  });

  test("flags invalid and duplicate UUIDs", () => {
    const m = manifests();
    m.rp.header.uuid = "not-a-uuid";
    m.test.modules[0]!.uuid = UUID.bp;
    const problems = validateManifests(m).join("\n");
    assert.match(problems, /invalid uuid "not-a-uuid"/);
    assert.match(problems, /is also used by/);
  });

  test("flags beta APIs in shipped packs", () => {
    const m = manifests();
    m.bp.dependencies = [{ module_name: "@minecraft/server", version: "2.13.0-beta" }];
    assert.match(validateManifests(m).join("\n"), /not a stable API/);
  });

  test("allows beta APIs in the test pack", () => {
    const problems = validateManifests(manifests());
    assert.ok(!problems.some((p) => p.startsWith("TEST")), problems.join("\n"));
  });

  test("flags wrong module types, script entry and unknown modules", () => {
    const m = manifests();
    m.rp.modules[0]!.type = "data";
    m.bp.modules[1]!.entry = "scripts/index.js";
    m.bp.dependencies!.push({ module_name: "@minecraft/not-real", version: "1.0.0" });
    const problems = validateManifests(m).join("\n");
    assert.match(problems, /unexpected type "data"/);
    assert.match(problems, /entry must be "scripts\/main.js"/);
    assert.match(problems, /unknown script module dependency "@minecraft\/not-real"/);
  });

  test("flags unsupported format_version", () => {
    const m = manifests();
    m.bp.format_version = 1;
    assert.match(validateManifests(m).join("\n"), /format_version must be 2 or 3/);
  });
});
