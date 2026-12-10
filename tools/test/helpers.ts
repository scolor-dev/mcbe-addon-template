import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { type AddonConfig } from "../lib/config.ts";
import { type Manifests } from "../lib/manifest.ts";

/** A fresh temp directory, removed when the test file finishes. */
export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "addon-tools-test-"));
  after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

export const config: AddonConfig = {
  name: "my-addon",
  displayName: "My Addon",
  namespace: "myaddon",
  minecraftVersion: "1.26.70",
  build: { minify: false },
  bds: { version: "1.26.70.3", serverProperties: {} },
  test: { startupTimeoutSec: 180, smokeSettleSec: 10, gametestTimeoutSec: 300, ignoreLogPatterns: [] },
};

export const UUID = {
  bp: "11111111-1111-4111-8111-111111111111",
  bpData: "11111111-1111-4111-8111-111111111112",
  bpScript: "11111111-1111-4111-8111-111111111113",
  rp: "22222222-2222-4222-8222-222222222221",
  rpRes: "22222222-2222-4222-8222-222222222222",
  test: "33333333-3333-4333-8333-333333333331",
  testData: "33333333-3333-4333-8333-333333333332",
  testScript: "33333333-3333-4333-8333-333333333333",
};

/** Valid manifests, deliberately out of sync (version 0.0.1, old engine, no pack links). */
export function manifests(): Manifests {
  return {
    bp: {
      format_version: 3,
      header: { name: "BP", description: "", uuid: UUID.bp, version: "0.0.1", min_engine_version: "1.20.0" },
      modules: [
        { type: "data", uuid: UUID.bpData, version: "0.0.1" },
        { type: "script", language: "javascript", uuid: UUID.bpScript, version: "0.0.1", entry: "scripts/main.js" },
      ],
      dependencies: [{ module_name: "@minecraft/server", version: "1.0.0" }],
    },
    rp: {
      format_version: 3,
      header: { name: "RP", description: "", uuid: UUID.rp, version: "0.0.1", min_engine_version: "1.20.0" },
      modules: [{ type: "resources", uuid: UUID.rpRes, version: "0.0.1" }],
    },
    test: {
      format_version: 3,
      header: { name: "TEST", description: "", uuid: UUID.test, version: "0.0.1", min_engine_version: "1.20.0" },
      modules: [
        { type: "data", uuid: UUID.testData, version: "0.0.1" },
        { type: "script", language: "javascript", uuid: UUID.testScript, version: "0.0.1", entry: "scripts/main.js" },
      ],
      dependencies: [
        { module_name: "@minecraft/server", version: "1.0.0" },
        { module_name: "@minecraft/server-gametest", version: "1.0.0-beta" },
      ],
    },
  };
}
