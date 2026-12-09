import { defineCommand } from "../lib/command.ts";
import { loadConfig } from "../lib/config.ts";
import { log, UserError } from "../lib/log.ts";
import { GAMETEST_TAG, runGameTests, runSmoke } from "../lib/testing.ts";

const SUITES = ["smoke", "gametest", "all"] as const;

export default defineCommand({
  name: "test",
  summary: "Run the BDS smoke test and/or GameTests headlessly",
  args: "[smoke|gametest|all]",
  description:
    "Downloads the Bedrock Dedicated Server pinned in addon.config.json (cached in .cache/bds)\n" +
    "and runs it headlessly. On macOS (or ARM Linux) BDS runs inside Docker.\n\n" +
    "  smoke     Boot with the production packs; fail on any content-log/script error.\n" +
    "  gametest  Boot with the test pack + Beta APIs and run every GameTest in test/gametest.\n" +
    "  all       Both (default).\n\n" +
    "JUnit reports are written to dist/test-results/.",
  options: {
    "no-build": { type: "boolean", description: "Use the existing dist/packs instead of rebuilding" },
    verbose: { type: "boolean", short: "v", description: "Print the full server log" },
    tag: { type: "string", value: "<tag>", description: `Only run GameTests with this tag (default: ${GAMETEST_TAG})` },
  },
  examples: ["npm test", "npm run test:gametest -- --verbose", "npm run test:gametest -- --tag smoke"],
  async run({ values, positionals }) {
    const suite = (positionals[0] ?? "all") as (typeof SUITES)[number];
    if (!SUITES.includes(suite)) throw new UserError(`Unknown suite "${suite}". Use: ${SUITES.join(", ")}`);
    const config = await loadConfig();
    const opts = { build: !values["no-build"], verbose: Boolean(values["verbose"]) };

    let ok = true;
    if (suite === "smoke" || suite === "all") ok = (await runSmoke(config, opts)) && ok;
    if (suite === "gametest" || suite === "all") {
      ok = (await runGameTests(config, { ...opts, tag: values["tag"] as string | undefined })) && ok;
    }
    if (!ok) log.error("Tests failed");
    return ok ? 0 : 1;
  },
});
