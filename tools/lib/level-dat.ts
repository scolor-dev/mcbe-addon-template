import { readFile, writeFile } from "node:fs/promises";
import nbt from "prismarine-nbt";

/**
 * Bedrock `level.dat` = 8-byte header (storage version: int32 LE, payload length: int32 LE)
 * followed by an uncompressed little-endian NBT compound.
 */
export async function readLevelDat(path: string): Promise<{ version: number; root: nbt.NBT }> {
  const buf = await readFile(path);
  const version = buf.readInt32LE(0);
  const { parsed } = await nbt.parse(buf.subarray(8), "little");
  return { version, root: parsed };
}

export async function writeLevelDat(path: string, version: number, root: nbt.NBT): Promise<void> {
  const body = nbt.writeUncompressed(root, "little");
  const header = Buffer.alloc(8);
  header.writeInt32LE(version, 0);
  header.writeInt32LE(body.length, 4);
  await writeFile(path, Buffer.concat([header, body]));
}

/**
 * Toggles world experiments (e.g. `gametest` = "Beta APIs") and other byte/int game rules.
 * Experiments cannot be enabled from server.properties, so we patch level.dat directly.
 */
export async function patchLevelDat(
  path: string,
  opts: { experiments?: string[]; bytes?: Record<string, number>; ints?: Record<string, number> },
): Promise<void> {
  const { version, root } = await readLevelDat(path);
  const value = root.value as Record<string, nbt.Tags[nbt.TagType]>;

  if (opts.experiments && opts.experiments.length > 0) {
    const exp = (value["experiments"] as nbt.Compound | undefined) ?? { type: "compound", value: {} };
    for (const name of opts.experiments) exp.value[name] = nbt.byte(1);
    exp.value["experiments_ever_used"] = nbt.byte(1);
    exp.value["saved_with_toggled_experiments"] = nbt.byte(1);
    value["experiments"] = exp;
  }
  for (const [k, v] of Object.entries(opts.bytes ?? {})) value[k] = nbt.byte(v);
  for (const [k, v] of Object.entries(opts.ints ?? {})) value[k] = nbt.int(v);

  await writeLevelDat(path, version, root);
}
