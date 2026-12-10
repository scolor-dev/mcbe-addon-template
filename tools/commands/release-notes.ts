import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { defineCommand } from "../lib/command.ts";
import { loadConfig, readPackageVersion } from "../lib/config.ts";
import { log } from "../lib/log.ts";
import { paths } from "../lib/paths.ts";
import { commitsBetween, formatReleaseNotes, previousTag, refExists, repositoryUrl } from "../lib/release-notes.ts";

export default defineCommand({
  name: "release-notes",
  summary: "Generate release notes from the commits since the previous tag",
  args: "[tag]",
  description:
    "Lists the commits between the previous v* tag and <tag> (default: v<package.json version>),\n" +
    "grouped by Conventional Commit type (feat / fix / perf / other). Used by the release workflow.\n" +
    "Works without pull requests: commits pushed straight to main are included.",
  options: {
    output: { type: "string", short: "o", value: "<file>", description: "Write to a file instead of stdout" },
  },
  examples: ["npm run cli -- release-notes", "node tools/cli.ts release-notes v1.2.0 -o dist/release-notes.md"],
  async run({ values, positionals }) {
    const config = await loadConfig();
    const version = await readPackageVersion();
    const tag = positionals[0] ?? `v${version}`;
    // Before tagging (preview), describe what HEAD would release.
    const tagged = await refExists(tag);
    const end = tagged ? tag : "HEAD";
    const prev = await previousTag(end, tagged);
    const notes = formatReleaseNotes({
      tag,
      previousTag: prev,
      commits: await commitsBetween(prev, end),
      repoUrl: await repositoryUrl(),
      mcaddon: `${config.name}-${tag.replace(/^v/, "")}.mcaddon`,
    });

    const output = values["output"] as string | undefined;
    if (!output) {
      process.stdout.write(notes);
      return 0;
    }
    const file = resolve(paths.root, output);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, notes);
    log.success(`Release notes for ${tag}${prev ? ` (since ${prev})` : ""} → ${output}`);
    return 0;
  },
});
