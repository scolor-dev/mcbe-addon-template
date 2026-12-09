import { spawn, type SpawnOptions } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { paths } from "./paths.ts";

const isWin = process.platform === "win32";

/** Resolves a binary from node_modules/.bin (works for npm and pnpm layouts). */
export function localBin(name: string): string {
  const p = join(paths.root, "node_modules", ".bin", isWin ? `${name}.cmd` : name);
  return existsSync(p) ? p : name;
}

/** Runs a command, streaming output. Resolves with the exit code (never rejects on non-zero). */
export function run(cmd: string, args: string[], opts: SpawnOptions = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      cwd: paths.root,
      // .cmd shims on Windows need a shell.
      shell: isWin && /\.(cmd|bat)$/i.test(cmd),
      ...opts,
    });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

/** Runs a command and captures stdout. Rejects on non-zero exit. */
export function capture(cmd: string, args: string[], opts: SpawnOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: paths.root, shell: isWin && /\.(cmd|bat)$/i.test(cmd), ...opts });
    let out = "";
    let err = "";
    child.stdout?.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr?.on("data", (d: Buffer) => (err += d.toString()));
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve(out.trim()) : reject(new Error(`${cmd} exited with ${code}: ${err.trim()}`)),
    );
  });
}

export async function commandExists(cmd: string, args = ["--version"]): Promise<boolean> {
  try {
    await capture(cmd, args);
    return true;
  } catch {
    return false;
  }
}
