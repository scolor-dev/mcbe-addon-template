import { watch } from "node:fs";
import { join, relative } from "node:path";
import { detectRuntime, installDir } from "../lib/bds.ts";
import { build, type BuildResult } from "../lib/build.ts";
import { defineCommand } from "../lib/command.ts";
import { loadConfig, packDirName } from "../lib/config.ts";
import { parseDeployTarget } from "../lib/deploy-targets.ts";
import { mirrorDir } from "../lib/fsx.ts";
import { log } from "../lib/log.ts";
import { paths, r } from "../lib/paths.ts";
import { startDevServer } from "./bds.ts";
import { deployToGame } from "./deploy.ts";

const WATCHED = ["src", "packs"];

export default defineCommand({
  name: "dev",
  summary: "Watch src/ and packs/, rebuild and redeploy on every change",
  description:
    "Rebuilds on every change in src/ or packs/ and copies the result to the deploy target.\n" +
    "  - Game targets (windows, preview, …): run /reload in-game to reload scripts.\n" +
    "  - --target bds: starts a local dedicated server and sends `reload` automatically.\n" +
    "    This is the way to try the add-on from macOS: connect a Windows/mobile client to it.",
  options: {
    target: { type: "string", short: "t", value: "<target>", description: "Deploy target (env: DEPLOY_TARGET)" },
    fresh: { type: "boolean", description: "--target bds: start with a new world" },
  },
  examples: ["npm run dev", "npm run dev -- --target preview", "npm run dev -- --target bds"],
  async run({ values }) {
    const config = await loadConfig();
    const target = parseDeployTarget(values["target"] as string | undefined);

    let deploy: (built: BuildResult) => Promise<void>;
    if (target === "bds") {
      const first = await build(config, { mode: "development", tests: false });
      const server = await startDevServer(config, first, { fresh: Boolean(values["fresh"]) });
      const dir = installDir(config.bds.version, detectRuntime().platform);
      deploy = async (built) => {
        await mirrorDir(built.bp, join(dir, "behavior_packs", packDirName.bp(config)));
        await mirrorDir(built.rp, join(dir, "resource_packs", packDirName.rp(config)));
        server.send("reload");
        log.success("Copied to BDS and sent /reload");
      };
      void server.exited.then(() => process.exit(0));
    } else {
      deploy = (built) => deployToGame(config, target, built);
      await deploy(await build(config, { mode: "development", tests: false }));
    }

    let timer: NodeJS.Timeout | undefined;
    let running = false;
    let queued = false;
    const rebuild = async () => {
      if (running) {
        queued = true;
        return;
      }
      running = true;
      try {
        const started = performance.now();
        const built = await build(config, { mode: "development", tests: false });
        log.info(`Rebuilt in ${Math.round(performance.now() - started)}ms`);
        await deploy(built);
      } catch (err) {
        log.error(err instanceof Error ? err.message : String(err));
      } finally {
        running = false;
        if (queued) {
          queued = false;
          void rebuild();
        }
      }
    };

    for (const dir of WATCHED) {
      watch(r(dir), { recursive: true }, (_event, file) => {
        if (file && /(^|[\\/])\.|~$/.test(file)) return; // editor temp files
        if (file) log.dim(`  changed: ${relative(paths.root, join(r(dir), file))}`);
        clearTimeout(timer);
        timer = setTimeout(() => void rebuild(), 150);
      });
    }
    log.info(`Watching ${WATCHED.join(", ")} → ${target}. Press Ctrl+C to stop.`);
    await new Promise(() => {}); // run until interrupted
  },
});
