import { existsSync } from "node:fs";
import { join } from "node:path";
import { paths } from "./paths.ts";

export type PackageManager = "npm" | "pnpm";

/** Detects the package manager from the lockfile (falls back to the invoking agent, then npm). */
export function detectPackageManager(): PackageManager {
  if (existsSync(join(paths.root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(paths.root, "package-lock.json"))) return "npm";
  return process.env["npm_config_user_agent"]?.startsWith("pnpm") ? "pnpm" : "npm";
}

export const pmCommand = (pm: PackageManager): string => (process.platform === "win32" ? `${pm}.cmd` : pm);

/**
 * `npm run x` / `pnpm run x` for messages shown to the user.
 * Always `pnpm run`: `pnpm setup`, `pnpm deploy`, `pnpm upgrade`, `pnpm doctor` are pnpm built-ins.
 */
export function runHint(script: string, pm: PackageManager = detectPackageManager()): string {
  return `${pm} run ${script}`;
}
