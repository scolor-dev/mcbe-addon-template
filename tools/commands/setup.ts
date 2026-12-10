import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as p from "@clack/prompts";
import { defineCommand } from "../lib/command.ts";
import { type AddonConfig } from "../lib/config.ts";
import { capture, run } from "../lib/exec.ts";
import { readJson, writeJson } from "../lib/fsx.ts";
import { log, UserError } from "../lib/log.ts";
import { readManifests, writeManifests, type Manifests } from "../lib/manifest.ts";
import { paths, r } from "../lib/paths.ts";
import { type PackageManager, pmCommand, runHint } from "../lib/pm.ts";

/** UUIDs shipped with the template. Projects must not keep them (pack UUIDs must be globally unique). */
export const TEMPLATE_UUIDS = new Set([
  "805abd9d-696f-4d34-b1bf-dfa52709d463",
  "52a4b5e3-77e7-4a3e-9834-7ebf6d941362",
  "923a8b1f-8cfb-4c10-8951-fc97eba8c961",
  "029d61c1-564a-4d1c-9972-0f985e65e386",
  "958d56d2-9d20-46c2-9667-6b3f56bf21b9",
  "fdd996e0-07a9-4195-8404-e04809902dd4",
  "e3c699f1-a0f2-4e1f-baab-7ca3ae6ee9db",
  "6c91502d-0e6c-4a93-a7e2-0dba30ec3f85",
]);

export function usesTemplateUuids(m: Manifests): boolean {
  return Object.values(m).some((man) => TEMPLATE_UUIDS.has(man.header.uuid));
}

export interface SetupAnswers {
  displayName: string;
  name: string;
  namespace: string;
  description: string;
  author: string;
  pm: PackageManager;
}

export const slugify = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "my-addon";
export const toNamespace = (s: string): string => {
  const ns = s
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .replace(/^[^a-z]+/, "");
  return ns && ns !== "minecraft" ? ns.slice(0, 16) : "myaddon";
};

export const validate = {
  name: (v: string | undefined) => (/^[a-z0-9][a-z0-9_-]*$/.test(v ?? "") ? undefined : "Use a-z, 0-9, - and _"),
  namespace: (v: string | undefined) =>
    !/^[a-z][a-z0-9_]*$/.test(v ?? "")
      ? "Start with a-z; use a-z, 0-9 and _"
      : v === "minecraft"
        ? '"minecraft" is reserved'
        : undefined,
};

async function ask(defaults: SetupAnswers): Promise<SetupAnswers> {
  const cancel = () => {
    p.cancel("Setup cancelled");
    process.exit(1);
  };
  const text = async (opts: Parameters<typeof p.text>[0]) => {
    const v = await p.text(opts);
    if (p.isCancel(v)) cancel();
    return String(v ?? "");
  };

  const displayName = await text({ message: "Add-on display name", initialValue: defaults.displayName });
  const name = await text({
    message: "Folder / file name",
    initialValue: slugify(displayName),
    validate: validate.name,
  });
  const namespace = await text({
    message: "Namespace (used as <namespace>:identifier)",
    initialValue: toNamespace(name),
    validate: validate.namespace,
  });
  const description = await text({ message: "Description", initialValue: defaults.description });
  const author = await text({ message: "Author", initialValue: defaults.author, placeholder: "optional" });
  const pm = await p.select({
    message: "Package manager",
    initialValue: defaults.pm,
    options: [
      { value: "npm", label: "npm" },
      { value: "pnpm", label: "pnpm" },
    ],
  });
  if (p.isCancel(pm)) cancel();
  return { displayName, name, namespace, description, author, pm: pm as PackageManager };
}

/** Applies answers to config, manifests, package.json and language files. */
export async function applySetup(a: SetupAnswers): Promise<void> {
  const config = await readJson<AddonConfig>(paths.config);
  const oldNamespace = config.namespace;
  await writeJson(paths.config, { ...config, name: a.name, displayName: a.displayName, namespace: a.namespace });

  // Fresh UUIDs everywhere, keeping pack-to-pack references consistent.
  const m = await readManifests();
  const remap = new Map<string, string>();
  const fresh = (old: string) => {
    if (!remap.has(old)) remap.set(old, randomUUID());
    return remap.get(old)!;
  };
  const suffix = { bp: "BP", rp: "RP", test: "GameTests" } as const;
  for (const kind of ["bp", "rp", "test"] as const) {
    const man = m[kind];
    man.header.name = `${a.displayName} ${suffix[kind]}`;
    if (kind !== "test") man.header.description = a.description || `${suffix[kind]} of ${a.displayName}`;
    man.header.uuid = fresh(man.header.uuid);
    for (const mod of man.modules) mod.uuid = fresh(mod.uuid);
  }
  for (const man of Object.values(m)) {
    for (const dep of man.dependencies ?? []) if ("uuid" in dep) dep.uuid = fresh(dep.uuid);
  }
  await writeManifests(m);

  // Language keys are prefixed with the namespace (<namespace>.foo).
  const textsDir = r("packs/RP/texts");
  if (existsSync(textsDir) && oldNamespace !== a.namespace) {
    for (const file of await readdir(textsDir)) {
      if (!file.endsWith(".lang")) continue;
      const path = join(textsDir, file);
      const text = await readFile(path, "utf8");
      await writeFile(path, text.replace(new RegExp(`^${oldNamespace}\\.`, "gm"), `${a.namespace}.`));
    }
  }

  // VS Code debugger points at the built BP folder, whose name contains the add-on name.
  const launch = r(".vscode/launch.json");
  if (existsSync(launch)) {
    const text = await readFile(launch, "utf8");
    await writeFile(launch, text.replaceAll(`${config.name}_BP`, `${a.name}_BP`));
  }

  const pkg = await readJson<Record<string, unknown>>(paths.packageJson);
  pkg["name"] = a.name;
  pkg["description"] = a.description;
  if (a.author) pkg["author"] = a.author;
  else delete pkg["author"];
  await writeJson(paths.packageJson, pkg);
}

async function switchPackageManager(pm: PackageManager): Promise<number> {
  const pkg = await readJson<Record<string, unknown>>(paths.packageJson);
  const npmLock = r("package-lock.json");
  const pnpmLock = r("pnpm-lock.yaml");
  if (pm === "pnpm") {
    const version = await capture(pmCommand("pnpm"), ["--version"]).catch(() => {
      throw new UserError("pnpm is not installed. Run `corepack enable pnpm` (or `npm i -g pnpm`) and retry.");
    });
    pkg["packageManager"] = `pnpm@${version}`;
    await writeJson(paths.packageJson, pkg);
    await rm(npmLock, { force: true });
  } else {
    delete pkg["packageManager"];
    await writeJson(paths.packageJson, pkg);
    await rm(pnpmLock, { force: true });
  }
  log.step(`${pm} install`);
  return run(pmCommand(pm), ["install"]);
}

export default defineCommand({
  name: "setup",
  summary: "Initial setup: name, namespace, fresh UUIDs, package manager",
  description:
    "Turns the template into your project. Asks for a few values (or takes them as flags), then:\n" +
    "  - updates addon.config.json, package.json and every manifest.json\n" +
    "  - generates new UUIDs for every pack and module\n" +
    "  - renames language keys to the new namespace\n" +
    "  - installs dependencies with the chosen package manager (npm or pnpm)\n" +
    "Run it once, right after creating a repository from the template.",
  options: {
    yes: { type: "boolean", short: "y", description: "Non-interactive: accept flags/defaults without prompting" },
    "display-name": { type: "string", value: "<text>", description: "Add-on display name" },
    name: { type: "string", value: "<slug>", description: "Folder/file name (a-z0-9-_)" },
    namespace: { type: "string", value: "<ns>", description: "Namespace (a-z0-9_)" },
    description: { type: "string", value: "<text>", description: "Pack description" },
    author: { type: "string", value: "<text>", description: "Author written to package.json" },
    pm: { type: "string", value: "<npm|pnpm>", description: "Package manager" },
    "skip-install": { type: "boolean", description: "Do not run the package manager" },
    force: { type: "boolean", description: "Run even if setup was already done (regenerates UUIDs!)" },
  },
  examples: ["npm run setup", 'npm run setup -- --yes --display-name "Cool Tools" --namespace cooltools --pm pnpm'],
  async run({ values }) {
    const m = await readManifests();
    if (!usesTemplateUuids(m) && !values["force"]) {
      throw new UserError(
        "Setup has already been run (manifests no longer use the template UUIDs).\n" +
          "  Re-running would change pack UUIDs and break existing worlds. Use --force if you really mean it.",
      );
    }

    const config = await readJson<AddonConfig>(paths.config);
    const displayName = (values["display-name"] as string | undefined) ?? "My Addon";
    const name = (values["name"] as string | undefined) ?? slugify(displayName);
    const defaults: SetupAnswers = {
      displayName,
      name,
      namespace: (values["namespace"] as string | undefined) ?? toNamespace(name),
      description: (values["description"] as string | undefined) ?? "",
      author: (values["author"] as string | undefined) ?? "",
      pm: ((values["pm"] as string | undefined) ?? "npm") as PackageManager,
    };
    if (!["npm", "pnpm"].includes(defaults.pm)) throw new UserError('--pm must be "npm" or "pnpm"');

    let answers: SetupAnswers;
    if (values["yes"]) {
      const problem = validate.name(defaults.name) ?? validate.namespace(defaults.namespace);
      if (problem) throw new UserError(`Invalid value: ${problem}`);
      answers = defaults;
    } else {
      if (!process.stdin.isTTY) throw new UserError("No TTY: pass --yes with flags for non-interactive setup.");
      p.intro(`Set up your add-on (currently: ${config.displayName})`);
      answers = await ask(defaults);
    }

    await applySetup(answers);
    log.success(`Configured "${answers.displayName}" (${answers.name}, namespace ${answers.namespace})`);

    if (!values["skip-install"]) {
      const code = await switchPackageManager(answers.pm);
      if (code !== 0) return code;
    }
    if (!values["yes"]) p.outro("Done!");
    console.log(
      `\nNext steps:\n  ${runHint("doctor", answers.pm)}     check your environment\n` +
        `  ${runHint("dev", answers.pm)}        build + deploy on every change\n` +
        `  ${runHint("test", answers.pm)}       run the BDS smoke test and GameTests`,
    );
    return 0;
  },
});
