import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import nbt from "prismarine-nbt";
import { patchLevelDat, readLevelDat, writeLevelDat } from "../lib/level-dat.ts";
import { createFilledStructure } from "../lib/mcstructure.ts";
import { tempDir } from "./helpers.ts";

test("patchLevelDat enables experiments and keeps other fields", async () => {
  const file = join(await tempDir(), "level.dat");
  const root = nbt.comp({ LevelName: nbt.string("test"), Generator: nbt.int(2) }, "") as nbt.NBT;
  await writeLevelDat(file, 10, root);

  await patchLevelDat(file, { experiments: ["gametest"], ints: { Difficulty: 0 } });

  const { version, root: patched } = await readLevelDat(file);
  const v = nbt.simplify(patched) as Record<string, unknown>;
  assert.equal(version, 10);
  assert.equal(v["LevelName"], "test");
  assert.equal(v["Generator"], 2);
  assert.equal(v["Difficulty"], 0);
  assert.deepEqual(v["experiments"], { gametest: 1, experiments_ever_used: 1, saved_with_toggled_experiments: 1 });
});

test("level.dat header stores the payload length", async () => {
  const { readFile } = await import("node:fs/promises");
  const file = join(await tempDir(), "level.dat");
  await writeLevelDat(file, 10, nbt.comp({ a: nbt.byte(1) }, "") as nbt.NBT);
  const buf = await readFile(file);
  assert.equal(buf.readInt32LE(0), 10);
  assert.equal(buf.readInt32LE(4), buf.length - 8);
});

test("createFilledStructure produces a valid .mcstructure", async () => {
  const { parsed } = await nbt.parse(createFilledStructure([2, 3, 4], "minecraft:stone"), "little");
  const s = nbt.simplify(parsed) as {
    format_version: number;
    size: number[];
    structure: { block_indices: number[][]; palette: { default: { block_palette: { name: string }[] } } };
  };
  assert.equal(s.format_version, 1);
  assert.deepEqual(s.size, [2, 3, 4]);
  assert.equal(s.structure.block_indices.length, 2);
  assert.ok(s.structure.block_indices[0]!.every((i) => i === 0));
  assert.ok(s.structure.block_indices[1]!.every((i) => i === -1));
  assert.equal(s.structure.block_indices[0].length, 24);
  assert.equal(s.structure.palette.default.block_palette[0]!.name, "minecraft:stone");
});
