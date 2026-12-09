import { build, type BuildResult } from "../lib/build.ts";
import { defineCommand } from "../lib/command.ts";
import { type AddonConfig, loadConfig, packDirName } from "../lib/config.ts";
import {
  type DeployTarget,
  DEPLOY_TARGETS,
  packDestinations,
  parseDeployTarget,
  resolveComMojang,
  targetLooksInstalled,
} from "../lib/deploy-targets.ts";
import { mirrorDir } from "../lib/fsx.ts";
import { log } from "../lib/log.ts";
import { parseMode } from "./build.ts";

/** Copies built packs into the game's development_*_packs folders. */
export async function deployToGame(
  config: AddonConfig,
  target: Exclude<DeployTarget, "bds">,
  built: BuildResult,
): Promise<void> {
  const comMojang = resolveComMojang(target);
  if (!targetLooksInstalled(comMojang)) {
    log.warn(`${comMojang} does not exist yet (has the game been launched once?). Creating it.`);
  }
  const dest = packDestinations(comMojang, packDirName.bp(config), packDirName.rp(config));
  const [bp, rp] = await Promise.all([mirrorDir(built.bp, dest.bp), mirrorDir(built.rp, dest.rp)]);
  const changed = bp.copied + bp.removed + rp.copied + rp.removed;
  log.success(`Deployed to ${target} (${changed} file${changed === 1 ? "" : "s"} changed)`);
  log.dim(`  ${dest.bp}\n  ${dest.rp}`);
}

export default defineCommand({
  name: "deploy",
  summary: "Build once and copy packs into the game (or a local BDS)",
  description:
    "Builds, then copies the packs into the development_behavior_packs / development_resource_packs\n" +
    "folders of the chosen target. In-game, run /reload to pick up script changes.\n\n" +
    `Targets: ${DEPLOY_TARGETS.join(", ")}\n` +
    "  windows      Minecraft for Windows (default)\n" +
    "  preview      Minecraft Preview for Windows\n" +
    "  uwp          Legacy UWP install (before 1.21.120)\n" +
    "  uwp-preview  Legacy UWP Preview install\n" +
    "  custom       Any com.mojang folder, set DEPLOY_PATH in .env\n" +
    "  bds          Local dedicated server — use `bds start` / `dev --target bds` instead\n\n" +
    "The default target can be set with DEPLOY_TARGET in .env. WSL is detected automatically.",
  options: {
    target: { type: "string", short: "t", value: "<target>", description: "Deploy target (env: DEPLOY_TARGET)" },
    mode: { type: "string", short: "m", value: "<dev|prod>", default: "dev", description: "Build mode" },
  },
  examples: ["npm run deploy", "npm run deploy -- --target preview"],
  async run({ values }) {
    const config = await loadConfig();
    const target = parseDeployTarget(values["target"] as string | undefined);
    if (target === "bds") {
      log.info("For a local server use `npm run bds` (or `npm run dev -- --target bds` for watch mode).");
      return 1;
    }
    const built = await build(config, { mode: parseMode(values["mode"]), tests: false });
    await deployToGame(config, target, built);
  },
});
