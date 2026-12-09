import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { UserError } from "./log.ts";

/**
 * Where the game keeps `com.mojang` on each install flavour.
 * This table is the single place to touch when Mojang moves things again
 * (as it did in 1.21.120 with the UWP → GDK migration).
 */
export const GAME_TARGETS = {
  /** Minecraft for Windows (GDK, 1.21.120+). Default. */
  windows: { base: "APPDATA", rel: "Minecraft Bedrock/Users/Shared/games/com.mojang" },
  /** Minecraft Preview for Windows (GDK). */
  preview: { base: "APPDATA", rel: "Minecraft Bedrock Preview/Users/Shared/games/com.mojang" },
  /** Legacy UWP install (before 1.21.120). */
  uwp: { base: "LOCALAPPDATA", rel: "Packages/Microsoft.MinecraftUWP_8wekyb3d8bbwe/LocalState/games/com.mojang" },
  /** Legacy UWP Preview install. */
  "uwp-preview": {
    base: "LOCALAPPDATA",
    rel: "Packages/Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe/LocalState/games/com.mojang",
  },
} as const;

export type GameTarget = keyof typeof GAME_TARGETS;
export type DeployTarget = GameTarget | "custom" | "bds";
export const DEPLOY_TARGETS: DeployTarget[] = [...(Object.keys(GAME_TARGETS) as GameTarget[]), "custom", "bds"];

export function isWSL(): boolean {
  if (process.platform !== "linux") return false;
  if (process.env["WSL_DISTRO_NAME"]) return true;
  try {
    return /microsoft/i.test(readFileSync("/proc/version", "utf8"));
  } catch {
    return false;
  }
}

/** Reads a Windows environment variable — natively, or through cmd.exe + wslpath under WSL. */
function windowsEnv(name: "APPDATA" | "LOCALAPPDATA"): string | undefined {
  if (process.platform === "win32") return process.env[name];
  if (!isWSL()) return undefined;
  try {
    const win = execFileSync("cmd.exe", ["/c", `echo %${name}%`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (!win || win.includes("%")) return undefined;
    return execFileSync("wslpath", ["-u", win], { encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

export function parseDeployTarget(value: string | undefined): DeployTarget {
  const t = (value ?? process.env["DEPLOY_TARGET"] ?? "windows") as DeployTarget;
  if (!DEPLOY_TARGETS.includes(t)) {
    throw new UserError(`Unknown deploy target "${t}". Use one of: ${DEPLOY_TARGETS.join(", ")}`);
  }
  return t;
}

/** Resolves the `com.mojang` folder for a game target (not "bds"). */
export function resolveComMojang(target: Exclude<DeployTarget, "bds">): string {
  if (target === "custom") {
    const p = process.env["DEPLOY_PATH"];
    if (!p) throw new UserError('DEPLOY_TARGET=custom requires DEPLOY_PATH (path to a "com.mojang" folder) in .env');
    return p;
  }
  const def = GAME_TARGETS[target];
  const base = windowsEnv(def.base);
  if (!base) {
    throw new UserError(
      `Deploy target "${target}" needs Windows (or WSL). On ${process.platform}, use ` +
        '"--target bds" to test against a local dedicated server, or "--target custom" with DEPLOY_PATH.',
    );
  }
  return join(base, def.rel);
}

export function packDestinations(comMojang: string, bpDir: string, rpDir: string) {
  return {
    bp: join(comMojang, "development_behavior_packs", bpDir),
    rp: join(comMojang, "development_resource_packs", rpDir),
  };
}

export function targetLooksInstalled(comMojang: string): boolean {
  return existsSync(comMojang);
}
