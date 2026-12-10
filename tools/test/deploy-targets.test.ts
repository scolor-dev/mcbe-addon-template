import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { packDestinations, parseDeployTarget, resolveComMojang } from "../lib/deploy-targets.ts";

const saved = { ...process.env };
afterEach(() => {
  for (const k of ["DEPLOY_TARGET", "DEPLOY_PATH"]) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

test("parseDeployTarget: flag > env > windows", () => {
  delete process.env["DEPLOY_TARGET"];
  assert.equal(parseDeployTarget(undefined), "windows");
  process.env["DEPLOY_TARGET"] = "preview";
  assert.equal(parseDeployTarget(undefined), "preview");
  assert.equal(parseDeployTarget("bds"), "bds");
  assert.throws(() => parseDeployTarget("xbox"), /Unknown deploy target "xbox"/);
});

test("custom target uses DEPLOY_PATH", () => {
  delete process.env["DEPLOY_PATH"];
  assert.throws(() => resolveComMojang("custom"), /DEPLOY_PATH/);
  process.env["DEPLOY_PATH"] = "/mnt/com.mojang";
  assert.equal(resolveComMojang("custom"), "/mnt/com.mojang");
});

test("windows target resolves under %APPDATA% on Windows, explains itself elsewhere", () => {
  if (process.platform === "win32") {
    assert.equal(
      resolveComMojang("windows"),
      join(process.env["APPDATA"]!, "Minecraft Bedrock/Users/Shared/games/com.mojang"),
    );
  } else if (!process.env["WSL_DISTRO_NAME"]) {
    assert.throws(() => resolveComMojang("windows"), /needs Windows \(or WSL\)/);
  }
});

test("packDestinations", () => {
  assert.deepEqual(packDestinations("/x", "a_BP", "a_RP"), {
    bp: join("/x", "development_behavior_packs", "a_BP"),
    rp: join("/x", "development_resource_packs", "a_RP"),
  });
});
