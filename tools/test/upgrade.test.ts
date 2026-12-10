import assert from "node:assert/strict";
import { test } from "node:test";
import { cmpSemver, patchConfigText, pickGametestVersion } from "../commands/upgrade.ts";

test("cmpSemver orders numerically, not lexically", () => {
  assert.ok(cmpSemver("1.10.0", "1.9.0") > 0);
  assert.ok(cmpSemver("2.0.0", "10.0.0") < 0);
  assert.equal(cmpSemver("1.2.3", "1.2.3"), 0);
});

test("pickGametestVersion picks the beta built for the game version", () => {
  const versions = [
    "1.0.0-beta.1.26.60-stable",
    "1.0.0-beta.1.26.70-stable",
    "1.0.0-beta.1.26.70-preview.21",
    "1.1.0-beta.1.26.70-stable",
    "1.0.0-beta.1.26.80-stable",
  ];
  assert.equal(pickGametestVersion(versions, "1.26.70"), "1.1.0-beta.1.26.70-stable");
  assert.equal(pickGametestVersion(versions, "1.27.0"), undefined);
});

test("patchConfigText only touches minecraftVersion and bds.version", () => {
  const before = `{
  "name": "x",
  "version": "9.9.9",
  "minecraftVersion": "1.26.60",
  "bds": {
    "version": "1.26.60.1",
    "serverProperties": { "gamemode": "creative" }
  }
}
`;
  const after = patchConfigText(before, "1.26.70", "1.26.70.3");
  assert.equal(
    after,
    before.replace('"minecraftVersion": "1.26.60"', '"minecraftVersion": "1.26.70"').replace("1.26.60.1", "1.26.70.3"),
  );
  assert.match(after, /"version": "9.9.9"/);
});
