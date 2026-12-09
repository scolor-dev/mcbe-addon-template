import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

export async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8")) as T;
}

export async function writeJson(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`);
}

export async function emptyDir(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true });
  await mkdir(path, { recursive: true });
}

export async function copyDir(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true });
  await cp(from, to, { recursive: true, force: true });
}

async function listFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)));
}

async function sameContent(a: string, b: string): Promise<boolean> {
  const [sa, sb] = await Promise.all([stat(a), stat(b).catch(() => undefined)]);
  if (!sb || sa.size !== sb.size) return false;
  const hash = async (p: string) =>
    createHash("sha1")
      .update(await readFile(p))
      .digest("hex");
  return (await hash(a)) === (await hash(b));
}

/**
 * Makes `to` an exact copy of `from`, touching only changed files.
 * Overwriting in place (instead of rm + copy) plays nicer with a running game holding file handles.
 */
export async function mirrorDir(from: string, to: string): Promise<{ copied: number; removed: number }> {
  await mkdir(to, { recursive: true });
  const [src, dst] = await Promise.all([listFiles(from), listFiles(to)]);
  const srcSet = new Set(src);
  let copied = 0;
  let removed = 0;
  for (const file of src) {
    const a = join(from, file);
    const b = join(to, file);
    if (await sameContent(a, b)) continue;
    await mkdir(dirname(b), { recursive: true });
    await cp(a, b, { force: true });
    copied++;
  }
  for (const file of dst) {
    if (srcSet.has(file)) continue;
    await rm(join(to, file), { force: true });
    removed++;
  }
  return { copied, removed };
}
