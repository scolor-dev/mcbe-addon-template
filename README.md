# MCBE Addon Template

**English** | [日本語](README.ja.md)

A repository template for **Minecraft Bedrock Edition add-ons** written in **TypeScript** with the **Script API** — with
everything from local hot-deploy to headless server tests and automated GitHub Releases.

- **Setup CLI** — one command renames the project, generates fresh UUIDs and picks npm or pnpm
- **TypeScript + Script API** — esbuild bundling, strict type checking, stable APIs only in shipped packs
- **Local auto-deploy** — watch mode for Windows (GDK / Preview / UWP), WSL, a local dedicated server, or any folder
- **Minimal sample** — a custom command, a join message, translations in the resource pack
- **Static analysis** — `tsc`, ESLint (type-aware), Prettier, manifest validation
- **BDS headless smoke test** — boots Bedrock Dedicated Server and fails on any content-log or script error
- **GameTest** — automated logic and world tests running on BDS
- **Packaging** — `.mcaddon` + `.mcpack` files
- **GitHub Releases** — push a tag, get a release with the packages attached
- **Stays current** — a scheduled workflow opens a PR when a new Minecraft version ships

---

## Contents

- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Project layout](#project-layout)
- [Commands](#commands)
- [Configuration](#configuration)
- [Development workflow](#development-workflow)
- [Writing code](#writing-code)
- [Testing](#testing)
- [CI / Releases / Upgrades](#ci--releases--upgrades)
- [Debugging](#debugging)
- [Using pnpm](#using-pnpm)
- [Troubleshooting](#troubleshooting)
- [License](#license)

## Requirements

| What                                    | Why                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Node.js 22.18+** (24 LTS recommended) | The toolchain is TypeScript run natively by Node.js. See `.node-version`.                  |
| **npm** or **pnpm**                     | Package manager.                                                                           |
| **Docker** (macOS, ARM Linux)           | Bedrock Dedicated Server only ships for x86-64 Windows/Linux. Elsewhere it runs in Docker. |
| Minecraft for Windows                   | To play the add-on locally. Not needed for building or testing.                            |

Platform support at a glance:

| You develop on | Build / check / test | Deploy to the game                            | Play                               |
| -------------- | -------------------- | --------------------------------------------- | ---------------------------------- |
| Windows        | ✅ (BDS native)      | ✅ `windows`, `preview`, `uwp`, `uwp-preview` | ✅                                 |
| WSL            | ✅ (BDS native)      | ✅ deploys into the Windows game              | ✅ (on Windows)                    |
| Linux x86-64   | ✅ (BDS native)      | `bds`, `custom`                               | via a client connecting to the BDS |
| macOS          | ✅ (BDS in Docker)   | `bds`, `custom`                               | via a client connecting to the BDS |

## Quick start

1. Click **Use this template** on GitHub and clone your new repository.
2. Install and set up:

   ```sh
   npm install
   npm run setup      # name, namespace, fresh UUIDs, npm or pnpm
   npm run doctor     # checks your environment
   ```

3. Develop:

   ```sh
   npm run dev                    # Windows: deploys into Minecraft on every save
   npm run dev -- --target bds    # macOS/Linux: runs a local server you can join
   ```

   In-game, create a world with your packs enabled and run `/reload` after changes (the `bds` target reloads for you).

4. Test and ship:

   ```sh
   npm run check      # types, lint, format, manifests
   npm test           # BDS smoke test + GameTests
   npm version patch && git push --follow-tags   # → GitHub Release with .mcaddon
   ```

> [!IMPORTANT]
> Run `npm run setup` before anything else. Pack UUIDs must be unique worldwide; the ones shipped with the template are
> only placeholders, and `doctor` warns while they are still in use.

## Project layout

```
.
├── addon.config.json        # name, namespace, target Minecraft/BDS version, test settings
├── packs/
│   ├── BP/                  # behavior pack (manifest, icon, data). scripts/ is generated
│   └── RP/                  # resource pack (manifest, icon, texts/*.lang …)
├── src/                     # Script API code → bundled into BP/scripts/main.js
│   ├── main.ts              # entry point: registers features
│   ├── features/            # gameplay features (commands, events …)
│   ├── lib/                 # pure logic, easy to test
│   └── env.d.ts             # compile-time constants (ADDON_NAMESPACE …)
├── test/
│   ├── gametest/            # GameTests (*.test.ts) + helpers (framework.ts)
│   └── pack/                # manifest of the test-only behavior pack
├── tools/                   # the toolchain (cli.ts + commands/ + lib/ + test/)
├── .github/
│   ├── actions/setup/       # shared "install Node + deps" step (npm/pnpm aware)
│   └── workflows/           # ci.yml, release.yml, upgrade.yml
├── dist/                    # build output (git-ignored)
└── .cache/bds/              # downloaded dedicated servers (git-ignored)
```

## Commands

Every npm script is an alias for `node tools/cli.ts <command>`. Pass options after `--` (`npm run dev -- --target bds`),
and see built-in help with `node tools/cli.ts <command> --help`.

| npm script              | What it does                                                     |
| ----------------------- | ---------------------------------------------------------------- |
| `npm run setup`         | Initial setup (once, right after creating the repo)              |
| `npm run dev`           | Watch `src/` and `packs/`, rebuild and redeploy on every change  |
| `npm run build`         | Build into `dist/packs`                                          |
| `npm run deploy`        | Build once and copy into the game                                |
| `npm run check`         | All static checks (what CI runs)                                 |
| `npm run fix`           | `check --fix`: auto-fix lint/format, re-sync manifests           |
| `npm run sync`          | Sync manifest versions from `package.json` / `addon.config.json` |
| `npm test`              | BDS smoke test + GameTests                                       |
| `npm run test:smoke`    | BDS smoke test only                                              |
| `npm run test:gametest` | GameTests only                                                   |
| `npm run test:tools`    | Unit tests of the toolchain itself                               |
| `npm run package`       | Create `.mcaddon` / `.mcpack` in `dist/release`                  |
| `npm run bds`           | Start a local dedicated server with your packs                   |
| `npm run upgrade`       | Update to the latest Minecraft release                           |
| `npm run doctor`        | Check environment and configuration                              |
| `npm run cli -- <cmd>`  | Run any CLI command                                              |

### `setup`

Turns the template into your project: updates `addon.config.json`, `package.json`, every `manifest.json`, generates new
UUIDs for every pack and module, renames language keys to your namespace, and installs dependencies with npm or pnpm.
Refuses to run twice (changing UUIDs breaks existing worlds) unless `--force` is given.

| Option                  | Description                                                 |
| ----------------------- | ----------------------------------------------------------- |
| `-y, --yes`             | Non-interactive; use the flags/defaults below               |
| `--display-name <text>` | Name shown in-game                                          |
| `--name <slug>`         | Folder/file name (`a-z 0-9 - _`), default from display name |
| `--namespace <ns>`      | Namespace for `ns:identifiers` (`a-z 0-9 _`)                |
| `--description <text>`  | Pack description                                            |
| `--author <text>`       | Author in `package.json`                                    |
| `--pm <npm\|pnpm>`      | Package manager                                             |
| `--skip-install`        | Do not run the package manager                              |
| `--force`               | Run again even though setup was done (new UUIDs!)           |

```sh
npm run setup
npm run setup -- --yes --display-name "Cool Tools" --namespace cooltools --pm pnpm
```

### `dev`

Rebuilds on every change in `src/` or `packs/` and copies the result to the deploy target. Only changed files are copied.

| Option                | Description                                                        |
| --------------------- | ------------------------------------------------------------------ |
| `-t, --target <name>` | Deploy target (default: `DEPLOY_TARGET` in `.env`, else `windows`) |
| `--fresh`             | With `--target bds`: start with a new world                        |

With `--target bds` it starts a local Bedrock Dedicated Server and sends `reload` after each rebuild, so script changes
apply immediately. Your terminal becomes the server console (`op <player>`, `stop`, …).

### `build`

| Option                   | Description                                                           |
| ------------------------ | --------------------------------------------------------------------- |
| `-m, --mode <dev\|prod>` | `dev` (default): source maps. `prod`: no source maps, optional minify |
| `--tests`                | Also build the GameTest pack                                          |

The build fails if your code imports a `@minecraft/*` module that the BP manifest does not declare.

### `deploy`

Builds once and copies the packs into `development_behavior_packs` / `development_resource_packs`.

| Option                   | Description              |
| ------------------------ | ------------------------ |
| `-t, --target <name>`    | Deploy target            |
| `-m, --mode <dev\|prod>` | Build mode (default dev) |

Targets:

| Target        | Location                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `windows`     | `%APPDATA%\Minecraft Bedrock\Users\Shared\games\com.mojang` (GDK, 1.21.120+; default)               |
| `preview`     | `%APPDATA%\Minecraft Bedrock Preview\Users\Shared\games\com.mojang`                                 |
| `uwp`         | `%LOCALAPPDATA%\Packages\Microsoft.MinecraftUWP_8wekyb3d8bbwe\LocalState\games\com.mojang` (legacy) |
| `uwp-preview` | `%LOCALAPPDATA%\Packages\Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe\…` (legacy)                   |
| `custom`      | `DEPLOY_PATH` from `.env` — any `com.mojang` folder (network share, mounted device …)               |
| `bds`         | The local dedicated server — use `npm run bds` or `npm run dev -- --target bds`                     |

Under WSL the Windows paths are resolved automatically. All paths live in `tools/lib/deploy-targets.ts` — the single
place to update if Mojang moves them again.

### `check`

Runs, and reports all failures at the end:

1. `tsc` for game scripts + tests
2. `tsc` for tools
3. Unit tests of the toolchain (`tools/test`, Node's built-in `node:test`)
4. ESLint
5. Prettier
6. `addon.config.json` and manifest validation (UUID format/uniqueness, module types, script entry, **no beta APIs in
   shipped packs**)
7. Manifests in sync with `package.json`

| Option           | Description                                                |
| ---------------- | ---------------------------------------------------------- |
| `--fix`          | Apply ESLint/Prettier fixes and re-sync manifests          |
| `--only <names>` | Subset, comma separated: `types,unit,lint,format,manifest` |

### `sync`

Writes into every manifest: `header.version` and module versions from `package.json`, `min_engine_version` from
`addon.config.json`, `@minecraft/*` dependency versions from installed packages (`2.13.0-beta.1.26.70-stable` →
`2.13.0-beta`), and the BP → RP / TEST → BP dependencies. Runs automatically on `npm version`.

| Option    | Description                        |
| --------- | ---------------------------------- |
| `--check` | Only report; exit 1 if out of sync |

### `test`

```sh
npm test                    # = test all
npm run test:smoke
npm run test:gametest -- --verbose
```

| Argument / option      | Description                                              |
| ---------------------- | -------------------------------------------------------- |
| `smoke\|gametest\|all` | Suite to run (default `all`)                             |
| `--no-build`           | Test the existing `dist/packs`                           |
| `-v, --verbose`        | Print the full server log                                |
| `--tag <tag>`          | Only run GameTests with this tag (default `addon` = all) |

JUnit reports are written to `dist/test-results/`. See [Testing](#testing).

### `package`

Builds in production mode and writes `dist/release/<name>-<version>.mcaddon` (both packs, double-click to import) plus
one `.mcpack` per pack. `--no-build` packages the existing `dist/packs`.

### `release-notes`

Prints release notes for a tag (default `v<package.json version>`): the commits since the previous `v*` tag, grouped by
[Conventional Commit](https://www.conventionalcommits.org/) type — breaking changes, `feat`, `fix`, `perf`, other —
with links, plus install instructions. Version-bump commits made by `npm version` are left out. Works without pull
requests. Before tagging, it previews what `HEAD` would release.

| Option                | Description                       |
| --------------------- | --------------------------------- |
| `-o, --output <file>` | Write to a file instead of stdout |

```sh
npm run cli -- release-notes
```

### `bds`

| Subcommand        | Description                                                             |
| ----------------- | ----------------------------------------------------------------------- |
| `start` (default) | Build, copy packs into the server, start it with an interactive console |
| `fetch`           | Download the BDS version from `addon.config.json` into `.cache/bds`     |
| `path`            | Print the server folder                                                 |
| `clean`           | Delete `.cache/bds`                                                     |

`start --fresh` deletes the `dev` world first. Join from the game at `<this computer's IP>:19132` (the server is not
listed under LAN games when running in Docker — add it as a server).

### `upgrade`

Finds the latest stable Bedrock Dedicated Server and, in one go, updates `minecraftVersion` and `bds.version` in
`addon.config.json`, the `@minecraft/*` packages in `package.json`, reinstalls, and re-syncs manifests.

| Option         | Description                      |
| -------------- | -------------------------------- |
| `--dry-run`    | Only show what would change      |
| `--no-install` | Skip the package-manager install |

### `doctor`

Checks Node.js, dependencies, config, manifests, whether setup was run, the deploy target folder, the BDS runtime
(Docker on macOS) and the BDS cache. Exits 1 if something is broken.

## Configuration

### `addon.config.json`

| Key                       | Description                                                                  |
| ------------------------- | ---------------------------------------------------------------------------- |
| `name`                    | Folder/file base name: packs deploy as `<name>_BP` / `<name>_RP`             |
| `displayName`             | Name used for the pack names at setup                                        |
| `namespace`               | Your namespace (`<namespace>:hello`). Available in code as `ADDON_NAMESPACE` |
| `minecraftVersion`        | Written to `min_engine_version`. Updated by `upgrade`                        |
| `build.minify`            | Minify production builds (default `false`, keeps errors readable)            |
| `bds.version`             | BDS used by tests and `bds start`. Updated by `upgrade`                      |
| `bds.serverProperties`    | Extra `server.properties` for `bds start` (e.g. `{"gamemode": "creative"}`)  |
| `test.startupTimeoutSec`  | Max wait for the server to start (default 180)                               |
| `test.smokeSettleSec`     | How long the smoke test keeps running after start (default 10)               |
| `test.gametestTimeoutSec` | Max duration of a GameTest run (default 300)                                 |
| `test.ignoreLogPatterns`  | Regexes for log lines that must not fail the smoke test                      |

The pack version is `package.json` → `version`. Don't edit versions in manifests by hand; `sync` does it.

### `.env`

Copy `.env.example` to `.env` (git-ignored) for per-machine settings:

| Variable           | Description                                                |
| ------------------ | ---------------------------------------------------------- |
| `DEPLOY_TARGET`    | Default target for `dev`/`deploy`                          |
| `DEPLOY_PATH`      | `com.mojang` folder for `DEPLOY_TARGET=custom`             |
| `BDS_RUNTIME`      | `docker` to force Docker even where BDS could run natively |
| `BDS_DOWNLOAD_URL` | Override the BDS download URL                              |

## Development workflow

**Windows** — `npm run dev`. Create a world, enable your BP and RP (behavior pack first, the RP is pulled in as a
dependency), and use `/reload` after script changes. Changing manifests or adding new files sometimes needs a world
re-open.

**WSL** — same as Windows; the CLI finds the Windows `%APPDATA%` itself. Keep the repo inside the Linux filesystem
for fast file watching.

**macOS / Linux** — `npm run dev -- --target bds`. A dedicated server with your packs starts locally; script changes
are reloaded automatically. Connect from a Windows PC, console or phone on the same network to `<your IP>:19132`.
Without a client you can still rely on `npm test`.

**Any machine → a game on another machine** — mount/share the other machine's `com.mojang` folder and use
`DEPLOY_TARGET=custom` with `DEPLOY_PATH`.

## Writing code

- `src/main.ts` is the entry point. Put features in `src/features/` and pure logic in `src/lib/` (easy to test).
- Compile-time constants: `ADDON_NAMESPACE`, `ADDON_VERSION`, `ADDON_DEV` (see `src/env.d.ts`).
- Translatable text goes in `packs/RP/texts/*.lang`; keys are prefixed with your namespace (`setup` renames them).
- **Shipped packs use stable APIs only.** `check` fails if the BP/RP manifest depends on a `-beta` module, because
  players would have to enable experiments. Beta APIs are allowed in the test pack.
- Adding another native module (e.g. `@minecraft/server-ui`): `npm i -D --save-exact @minecraft/server-ui@<version>`,
  add `{ "module_name": "@minecraft/server-ui", "version": "…" }` to `packs/BP/manifest.json` dependencies, then
  `npm run sync` sets the right version. The build fails if you forget the manifest entry.
- Regular npm libraries (e.g. `@minecraft/math`, `@minecraft/vanilla-data`) are bundled into `main.js`.

## Testing

### Smoke test

Boots BDS with your **production** packs (no experiments), waits for startup plus a settle period, and fails if:

- the behavior pack is missing from the pack stack, or
- any `ERROR` line appears (script exceptions, broken JSON, unknown components …), or a configured pack is missing.

Known-harmless lines can be whitelisted with `test.ignoreLogPatterns`.

### GameTest

Tests live in `test/gametest/*.test.ts` and are imported from `test/gametest/index.ts`. They are bundled into a separate,
**test-only** behavior pack that depends on `@minecraft/server-gametest` (beta). It is never packaged or released.

```ts
import { normalizeName } from "../../src/lib/greeting";
import { assertEqual, gameTest, unitTest } from "./framework";

// Logic test: passes unless an assertion throws.
unitTest("greeting", "trims_whitespace", (test) => {
  assertEqual(test, normalizeName("  Alex  ", "Steve"), "Alex");
});

// World test: runs in an empty 8×8×8 arena; finish with succeed*/fail.
gameTest(
  "world",
  "sand_falls_onto_stone",
  (test) => {
    test.setBlockType("minecraft:stone", { x: 2, y: 1, z: 2 });
    test.setBlockType("minecraft:sand", { x: 2, y: 5, z: 2 });
    test.succeedWhenBlockPresent("minecraft:sand", { x: 2, y: 2, z: 2 }, true);
  },
  { maxTicks: 100, tags: ["physics"] },
);
```

`gameTest()` / `unitTest()` place each test in a generated empty structure (`<namespace>_test:arena`), tag it `addon`
(plus your `tags`), and set a default timeout of 100 ticks. Run a subset with `npm run test:gametest -- --tag physics`.

How a run works: the CLI starts BDS once to create a flat world, stops it, enables the **Beta APIs** experiment in
`level.dat` (it cannot be set from `server.properties`), starts it again, sends `gametest runset addon`, and collects
`onTestPassed` / `onTestFailed` lines. Tests that never finish are reported as timeouts.

## CI / Releases / Upgrades

| Workflow      | Trigger                       | What it does                                                                                                                        |
| ------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`      | push to `main`, pull requests | `check` → smoke test → GameTest → `package`; uploads test results and packages as artifacts                                         |
| `release.yml` | tag `v*.*.*`                  | verifies tag = `package.json` version, `check`, `test`, `package`, generates release notes, creates a GitHub Release with the files |
| `upgrade.yml` | daily + manual                | `upgrade`; if anything changed, runs `check` + `test` and opens a PR with the results                                               |

The BDS download is cached per version. The setup step picks npm or pnpm from the lockfile.

### Publishing a release

```sh
npm version patch          # or minor / major / 1.2.0 — bumps package.json, syncs manifests, commits, tags
git push --follow-tags     # release.yml builds, tests and publishes
```

Tags with a hyphen (`v1.2.0-beta.1`) become pre-releases. Release notes list the commits since the previous tag, grouped
by type (see [`release-notes`](#release-notes)). Writing commit messages as `feat: …` / `fix: …` makes them read best.

### Automatic Minecraft upgrades

`upgrade.yml` needs one repository setting: **Settings → Actions → General → Workflow permissions → "Allow GitHub
Actions to create and approve pull requests"**.

Pull requests opened with the default `GITHUB_TOKEN` do not trigger other workflows, so the upgrade workflow runs the
checks itself and reports them in the PR body. To have CI run on these PRs too, add a fine-grained personal access token
(contents + pull requests: read & write) as the secret `UPGRADE_PR_TOKEN`.

Other dependencies (TypeScript, ESLint, Actions …) are updated weekly by Dependabot (`.github/dependabot.yml`);
`@minecraft/*` is excluded there because it must move together with the game version.

## Debugging

`.vscode/launch.json` is set up for the **Minecraft Bedrock Debugger** extension (recommended in
`.vscode/extensions.json`):

1. `npm run dev` (development builds include source maps)
2. Start **Attach to Minecraft** in VS Code
3. In-game: `/script debugger connect`

Breakpoints in `src/*.ts` work through the source maps.

## Using pnpm

- Choose pnpm in `npm run setup` (or `--pm pnpm`): it removes `package-lock.json`, sets `packageManager`, and installs.
- Use **`pnpm run <script>`** — several script names (`setup`, `deploy`, `upgrade`, `doctor`) are pnpm built-in commands.
- `pnpm-workspace.yaml` (ignored by npm) lets `@minecraft/*` bypass pnpm 11's 24-hour release delay and allows esbuild's
  install script.
- CI detects `pnpm-lock.yaml` and uses pnpm automatically.

## Troubleshooting

| Problem                                                                      | Fix                                                                                 |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Deploy target "windows" needs Windows (or WSL)`                             | You are on macOS/Linux: use `--target bds` or `custom`.                             |
| Packs don't show up in-game                                                  | Run `npm run doctor`; check the path; restart the game once after the first deploy. |
| `requesting dependency on [...] but the Beta APIs experiment is not enabled` | A shipped pack uses a beta API. Use a stable version (`check` reports this).        |
| BDS download fails                                                           | Mojang may have changed the URL: set `BDS_DOWNLOAD_URL`, or run `npm run upgrade`.  |
| Tests time out on the first run in Docker                                    | Emulated x86-64 is slower: raise `test.startupTimeoutSec`.                          |
| `Docker is required…`                                                        | Install Docker Desktop (or OrbStack/Colima) and start it.                           |
| Smoke test fails on a harmless log line                                      | Add a regex to `test.ignoreLogPatterns`.                                            |
| `Setup has already been run`                                                 | Intentional: re-running changes UUIDs. Use `--force` only for a brand-new project.  |

## License

The template is released under [CC0 1.0](LICENSE): use it for anything, no attribution required. Replace the license
for your own project as you see fit.

The tests download the [Bedrock Dedicated Server](https://www.minecraft.net/download/server/bedrock); by using it you
agree to the [Minecraft End User License Agreement](https://www.minecraft.net/eula) and
[Privacy Policy](https://go.microsoft.com/fwlink/?LinkId=521839). This project is not affiliated with Mojang or
Microsoft.
