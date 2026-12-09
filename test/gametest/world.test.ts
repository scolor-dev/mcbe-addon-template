/**
 * Example of a world-level test: real blocks, real physics, inside the test arena.
 * Coordinates are relative to the arena's corner.
 */
import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import { gameTest } from "./framework";

gameTest("world", "sand_falls_onto_stone", (test) => {
  test.setBlockType(MinecraftBlockTypes.Stone, { x: 2, y: 1, z: 2 });
  test.setBlockType(MinecraftBlockTypes.Sand, { x: 2, y: 5, z: 2 });
  test.succeedWhenBlockPresent(MinecraftBlockTypes.Sand, { x: 2, y: 2, z: 2 }, true);
});
