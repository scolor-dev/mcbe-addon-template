import { existsSync } from "node:fs";
import { join } from "node:path";
import { detectRuntime, installDir } from "../lib/bds.ts";
import { defineCommand } from "../lib/command.ts";
import { loadConfig } from "../lib/config.ts";
import { DEPLOY_TARGETS, isWSL, parseDeployTarget, resolveComMojang } from "../lib/deploy-targets.ts";
import { commandExists } from "../lib/exec.ts";
import { log, paint } from "../lib/log.ts";
import { readManifests, validateManifests } from "../lib/manifest.ts";
import { paths } from "../lib/paths.ts";
import { detectPackageManager, runHint } from "../lib/pm.ts";
import { usesTemplateUuids } from "./setup.ts";

type Status = "ok" | "warn" | "fail";

export default defineCommand({
  name: "doctor",
  summary: "Check your environment and project configuration",
  description: "Reports Node.js, package manager, project config, deploy target and BDS runtime status.",
  async run() {
    const rows: [Status, string, string][] = [];
    const add = (s: Status, label: string, detail: string) => rows.push([s, label, detail]);

    const [major, minor] = process.versions.node.split(".").map(Number) as [number, number];
    const nodeOk = major > 22 || (major === 22 && minor >= 18);
    add(
      nodeOk ? "ok" : "fail",
      "Node.js",
      `${process.versions.node}${nodeOk ? "" : " (need >= 22.18 for native TypeScript)"}`,
    );

    const pm = detectPackageManager();
    add(
      existsSync(join(paths.root, "node_modules")) ? "ok" : "fail",
      "Dependencies",
      `${pm}${existsSync(join(paths.root, "node_modules")) ? "" : " — run install"}`,
    );

    let configOk = false;
    try {
      const config = await loadConfig();
      configOk = true;
      add(
        "ok",
        "addon.config.json",
        `${config.displayName} (${config.name}, ns: ${config.namespace}, MC ${config.minecraftVersion})`,
      );
      const m = await readManifests();
      const problems = validateManifests(m);
      add(problems.length ? "fail" : "ok", "Manifests", problems.length ? problems.join("; ") : "valid");
      if (usesTemplateUuids(m)) add("warn", "Setup", `template UUIDs still in use — run \`${runHint("setup")}\``);
      else add("ok", "Setup", "done");

      // Deploy target
      try {
        const target = parseDeployTarget(undefined);
        if (target === "bds") add("ok", "Deploy target", "bds");
        else {
          const dir = resolveComMojang(target);
          add(
            existsSync(dir) ? "ok" : "warn",
            "Deploy target",
            `${target}: ${dir}${existsSync(dir) ? "" : " (not found)"}`,
          );
        }
      } catch (err) {
        add("warn", "Deploy target", `${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
      }

      // BDS
      const runtime = detectRuntime();
      if (runtime.kind === "docker") {
        const docker = await commandExists("docker", ["info"]);
        add(
          docker ? "ok" : "fail",
          "BDS runtime",
          docker ? "Docker (linux/amd64)" : "Docker is required to run BDS on this OS (tests, `bds start`)",
        );
      } else add("ok", "BDS runtime", `native (${runtime.platform})`);
      const bdsDir = installDir(config.bds.version, runtime.platform);
      const cached = existsSync(join(bdsDir, ".installed"));
      add(
        cached ? "ok" : "warn",
        "BDS cache",
        cached ? `${config.bds.version}` : `${config.bds.version} not downloaded yet (auto on first test)`,
      );
    } catch (err) {
      if (!configOk) add("fail", "addon.config.json", err instanceof Error ? err.message : String(err));
    }

    if (isWSL()) add("ok", "Platform", "WSL (deploys to the Windows game)");
    else add("ok", "Platform", `${process.platform}/${process.arch}`);
    add("ok", "Deploy targets", DEPLOY_TARGETS.join(", "));

    const icon = { ok: paint("green", "✔"), warn: paint("yellow", "⚠"), fail: paint("red", "✖") };
    const width = Math.max(...rows.map(([, l]) => l.length));
    for (const [s, label, detail] of rows) console.log(`${icon[s]} ${label.padEnd(width)}  ${detail}`);
    const failed = rows.some(([s]) => s === "fail");
    if (failed) log.error("Some checks failed");
    return failed ? 1 : 0;
  },
});
