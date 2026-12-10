# MCBE Addon Template

[English](README.md) | **日本語**

**TypeScript** と **Script API** で **Minecraft 統合版（Bedrock Edition）のアドオン**を作るためのリポジトリテンプレートです。
ローカルでの自動デプロイから、サーバーを使った自動テスト、GitHub Releases への公開までがそろっています。

- **初期セットアップ CLI** — 1 コマンドでプロジェクト名の変更、UUID の再生成、npm / pnpm の選択
- **TypeScript + Script API** — esbuild でバンドル、厳格な型チェック、配布パックは安定版（stable）API のみ
- **ローカル自動デプロイ** — Windows（GDK / Preview / UWP）、WSL、ローカルの専用サーバー、任意のフォルダへ監視しながらデプロイ
- **最小サンプル** — カスタムコマンド、参加時メッセージ、リソースパックの翻訳ファイル
- **静的解析** — `tsc`、ESLint（型情報つき）、Prettier、マニフェスト検証
- **BDS ヘッドレススモークテスト** — 専用サーバー（Bedrock Dedicated Server）を起動し、コンテンツログやスクリプトのエラーがあれば失敗にする
- **GameTest** — BDS 上でロジックとワールドの自動テストを実行
- **パッケージ生成** — `.mcaddon` と `.mcpack`
- **GitHub Releases** — タグを push するとパッケージ付きのリリースを作成
- **最新版への追従** — 新しい Minecraft が出ると、定期ワークフローが更新 PR を作成

---

## 目次

- [必要なもの](#必要なもの)
- [クイックスタート](#クイックスタート)
- [ディレクトリ構成](#ディレクトリ構成)
- [コマンド](#コマンド)
- [設定](#設定)
- [開発の流れ](#開発の流れ)
- [コードを書く](#コードを書く)
- [テスト](#テスト)
- [CI / リリース / バージョン追従](#ci--リリース--バージョン追従)
- [デバッグ](#デバッグ)
- [pnpm を使う場合](#pnpm-を使う場合)
- [トラブルシューティング](#トラブルシューティング)
- [ライセンス](#ライセンス)

## 必要なもの

| もの                                  | 理由                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| **Node.js 22.18 以上**（24 LTS 推奨） | ツール類は Node.js が TypeScript を直接実行します。`.node-version` を参照。           |
| **npm** または **pnpm**               | パッケージマネージャ                                                                  |
| **Docker**（macOS、ARM Linux）        | BDS は x86-64 の Windows / Linux 版しかないため、それ以外では Docker 上で動かします。 |
| Minecraft（Windows 版）               | ローカルで遊ぶため。ビルドやテストには不要です。                                      |

環境ごとの対応状況：

| 開発する環境 | ビルド / 検査 / テスト     | ゲームへのデプロイ                            | 遊ぶ                               |
| ------------ | -------------------------- | --------------------------------------------- | ---------------------------------- |
| Windows      | ✅（BDS をネイティブ実行） | ✅ `windows`、`preview`、`uwp`、`uwp-preview` | ✅                                 |
| WSL          | ✅（BDS をネイティブ実行） | ✅ Windows 側のゲームへデプロイ               | ✅（Windows 側で）                 |
| Linux x86-64 | ✅（BDS をネイティブ実行） | `bds`、`custom`                               | BDS に別端末のクライアントから接続 |
| macOS        | ✅（BDS は Docker）        | `bds`、`custom`                               | BDS に別端末のクライアントから接続 |

## クイックスタート

1. GitHub で **Use this template** を押して新しいリポジトリを作り、clone します。
2. インストールとセットアップ：

   ```sh
   npm install
   npm run setup      # 名前、namespace、UUID の再生成、npm / pnpm の選択
   npm run doctor     # 環境チェック
   ```

3. 開発：

   ```sh
   npm run dev                    # Windows：保存するたびに Minecraft へデプロイ
   npm run dev -- --target bds    # macOS / Linux：参加できるローカルサーバーを起動
   ```

   ゲーム内でパックを有効にしたワールドを作り、変更後に `/reload` を実行します（`bds` ターゲットでは自動で実行されます）。

4. テストと公開：

   ```sh
   npm run check      # 型、lint、整形、マニフェスト
   npm test           # BDS スモークテスト + GameTest
   npm version patch && git push --follow-tags   # → .mcaddon 付きの GitHub Release
   ```

> [!IMPORTANT]
> 最初に必ず `npm run setup` を実行してください。パックの UUID は世界中で一意である必要があります。
> テンプレートに入っている UUID は仮のもので、使い続けていると `doctor` が警告します。

## ディレクトリ構成

```
.
├── addon.config.json        # 名前、namespace、対象の Minecraft / BDS バージョン、テスト設定
├── packs/
│   ├── BP/                  # ビヘイビアーパック（manifest、アイコン、データ）。scripts/ は生成物
│   └── RP/                  # リソースパック（manifest、アイコン、texts/*.lang など）
├── src/                     # Script API のコード → BP/scripts/main.js にバンドル
│   ├── main.ts              # エントリポイント：機能を登録する
│   ├── features/            # ゲームプレイの機能（コマンド、イベントなど）
│   ├── lib/                 # 純粋なロジック（テストしやすい）
│   └── env.d.ts             # コンパイル時定数（ADDON_NAMESPACE など）
├── test/
│   ├── gametest/            # GameTest（*.test.ts）とヘルパー（framework.ts）
│   └── pack/                # テスト専用ビヘイビアーパックの manifest
├── tools/                   # ツール類（cli.ts + commands/ + lib/ + test/）
├── .github/
│   ├── actions/setup/       # 共通の「Node と依存のインストール」（npm / pnpm 自動判定）
│   └── workflows/           # ci.yml、release.yml、upgrade.yml
├── dist/                    # ビルド出力（git 管理外）
└── .cache/bds/              # ダウンロードした専用サーバー（git 管理外）
```

## コマンド

npm scripts はすべて `node tools/cli.ts <command>` の別名です。オプションは `--` の後ろに書きます（`npm run dev -- --target bds`）。
`node tools/cli.ts <command> --help` で各コマンドのヘルプを表示できます。

| npm script              | 内容                                                                    |
| ----------------------- | ----------------------------------------------------------------------- |
| `npm run setup`         | 初期セットアップ（リポジトリ作成直後に 1 回）                           |
| `npm run dev`           | `src/` と `packs/` を監視し、変更のたびに再ビルドしてデプロイ           |
| `npm run build`         | `dist/packs` へビルド                                                   |
| `npm run deploy`        | 1 回だけビルドしてゲームへコピー                                        |
| `npm run check`         | 静的チェック一式（CI と同じ内容）                                       |
| `npm run fix`           | `check --fix`：lint と整形を自動修正し、マニフェストを再同期            |
| `npm run sync`          | `package.json` / `addon.config.json` からマニフェストのバージョンを同期 |
| `npm test`              | BDS スモークテスト + GameTest                                           |
| `npm run test:smoke`    | BDS スモークテストのみ                                                  |
| `npm run test:gametest` | GameTest のみ                                                           |
| `npm run test:tools`    | ツール自体の単体テスト                                                  |
| `npm run package`       | `dist/release` に `.mcaddon` / `.mcpack` を生成                         |
| `npm run bds`           | パックを入れたローカル専用サーバーを起動                                |
| `npm run upgrade`       | 最新の Minecraft に更新                                                 |
| `npm run doctor`        | 環境と設定をチェック                                                    |
| `npm run cli -- <cmd>`  | 任意の CLI コマンドを実行                                               |

### `setup`

テンプレートを自分のプロジェクトに変えます。`addon.config.json`、`package.json`、すべての `manifest.json` を書き換え、
全パック・全モジュールの UUID を新しく作り、翻訳キーを自分の namespace に変え、npm か pnpm で依存をインストールします。
UUID が変わると既存のワールドが壊れるため、2 回目の実行は `--force` がないと拒否します。

| オプション              | 説明                                                          |
| ----------------------- | ------------------------------------------------------------- |
| `-y, --yes`             | 対話なしで実行し、以下のフラグか既定値を使う                  |
| `--display-name <text>` | ゲーム内で表示する名前                                        |
| `--name <slug>`         | フォルダ名・ファイル名（`a-z 0-9 - _`）。既定は表示名から生成 |
| `--namespace <ns>`      | `ns:識別子` に使う namespace（`a-z 0-9 _`）                   |
| `--description <text>`  | パックの説明                                                  |
| `--author <text>`       | `package.json` の作者                                         |
| `--pm <npm\|pnpm>`      | パッケージマネージャ                                          |
| `--skip-install`        | インストールを実行しない                                      |
| `--force`               | セットアップ済みでも実行する（UUID が変わります！）           |

```sh
npm run setup
npm run setup -- --yes --display-name "Cool Tools" --namespace cooltools --pm pnpm
```

### `dev`

`src/` か `packs/` が変わるたびに再ビルドし、デプロイ先へコピーします。コピーするのは変更されたファイルだけです。

| オプション            | 説明                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `-t, --target <name>` | デプロイ先（既定：`.env` の `DEPLOY_TARGET`、なければ `windows`） |
| `--fresh`             | `--target bds` のとき、新しいワールドで始める                     |

`--target bds` を指定すると、ローカルで専用サーバーを起動し、再ビルドのたびに `reload` を送るので、スクリプトの変更がすぐ反映されます。
ターミナルはそのままサーバーのコンソールになります（`op <プレイヤー名>`、`stop` など）。

### `build`

| オプション               | 説明                                                                         |
| ------------------------ | ---------------------------------------------------------------------------- |
| `-m, --mode <dev\|prod>` | `dev`（既定）：ソースマップあり。`prod`：ソースマップなし、minify は設定次第 |
| `--tests`                | GameTest パックもビルドする                                                  |

コードが `@minecraft/*` モジュールを import しているのに BP の manifest に宣言がない場合、ビルドは失敗します。

### `deploy`

1 回だけビルドし、`development_behavior_packs` / `development_resource_packs` にコピーします。

| オプション               | 説明                     |
| ------------------------ | ------------------------ |
| `-t, --target <name>`    | デプロイ先               |
| `-m, --mode <dev\|prod>` | ビルドモード（既定 dev） |

デプロイ先：

| ターゲット    | 場所                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `windows`     | `%APPDATA%\Minecraft Bedrock\Users\Shared\games\com.mojang`（GDK 版、1.21.120 以降。既定）         |
| `preview`     | `%APPDATA%\Minecraft Bedrock Preview\Users\Shared\games\com.mojang`                                |
| `uwp`         | `%LOCALAPPDATA%\Packages\Microsoft.MinecraftUWP_8wekyb3d8bbwe\LocalState\games\com.mojang`（旧版） |
| `uwp-preview` | `%LOCALAPPDATA%\Packages\Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe\…`（旧版）                   |
| `custom`      | `.env` の `DEPLOY_PATH`。任意の `com.mojang` フォルダ（共有フォルダ、マウントした端末など）        |
| `bds`         | ローカル専用サーバー。`npm run bds` か `npm run dev -- --target bds` を使います                    |

WSL では Windows 側のパスを自動で解決します。パスはすべて `tools/lib/deploy-targets.ts` にまとめてあるので、
Mojang がまた場所を変えたときはここだけ直せば済みます。

### `check`

次の項目をすべて実行し、失敗したものを最後にまとめて報告します。

1. ゲームスクリプトとテストの `tsc`
2. ツール類の `tsc`
3. ツール自体の単体テスト（`tools/test`、Node 標準の `node:test`）
4. ESLint
5. Prettier
6. `addon.config.json` とマニフェストの検証（UUID の形式と重複、モジュール種別、スクリプトのエントリ、**配布パックに beta API を使っていないか**）
7. マニフェストが `package.json` と同期しているか

| オプション       | 説明                                                            |
| ---------------- | --------------------------------------------------------------- |
| `--fix`          | ESLint / Prettier の自動修正とマニフェストの再同期              |
| `--only <names>` | 一部だけ実行（カンマ区切り）：`types,unit,lint,format,manifest` |

### `sync`

すべてのマニフェストに次の値を書き込みます。`npm version` のときに自動で実行されます。

- `header.version` とモジュールのバージョン ← `package.json`
- `min_engine_version` ← `addon.config.json`
- `@minecraft/*` 依存のバージョン ← インストール済みパッケージ（例：`2.13.0-beta.1.26.70-stable` → `2.13.0-beta`）
- BP → RP、TEST → BP のパック間依存

| オプション | 説明                                      |
| ---------- | ----------------------------------------- |
| `--check`  | 書き換えずに報告のみ。ずれていれば exit 1 |

### `test`

```sh
npm test                    # = test all
npm run test:smoke
npm run test:gametest -- --verbose
```

| 引数 / オプション      | 説明                                                |
| ---------------------- | --------------------------------------------------- |
| `smoke\|gametest\|all` | 実行するテスト（既定 `all`）                        |
| `--no-build`           | 既存の `dist/packs` をテストする                    |
| `-v, --verbose`        | サーバーのログをすべて表示                          |
| `--tag <tag>`          | このタグの GameTest だけ実行（既定 `addon` = 全部） |

JUnit 形式のレポートを `dist/test-results/` に出力します。詳しくは[テスト](#テスト)を参照。

### `package`

本番モードでビルドし、`dist/release/<name>-<version>.mcaddon`（両パック入り。ダブルクリックで取り込めます）と、
パックごとの `.mcpack` を出力します。`--no-build` を付けると既存の `dist/packs` をそのまま固めます。

### `release-notes`

タグ（既定は `v<package.json のバージョン>`）のリリースノートを出力します。前回の `v*` タグからのコミットを
[Conventional Commits](https://www.conventionalcommits.org/ja/) の種類ごと（破壊的変更、`feat`、`fix`、`perf`、その他）にまとめ、
リンクとインストール方法を付けます。`npm version` が作るバージョン番号だけのコミットは除きます。
PR を使わない運用でも動きます。タグを打つ前に実行すると、`HEAD` をリリースした場合の内容を確認できます。

| オプション            | 説明                                 |
| --------------------- | ------------------------------------ |
| `-o, --output <file>` | 標準出力の代わりにファイルへ書き出す |

```sh
npm run cli -- release-notes
```

### `bds`

| サブコマンド    | 説明                                                                   |
| --------------- | ---------------------------------------------------------------------- |
| `start`（既定） | ビルドし、パックをサーバーにコピーして、操作できるコンソール付きで起動 |
| `fetch`         | `addon.config.json` の BDS バージョンを `.cache/bds` にダウンロード    |
| `path`          | サーバーのフォルダを表示                                               |
| `clean`         | `.cache/bds` を削除                                                    |

`start --fresh` は `dev` ワールドを削除してから起動します。ゲームからは `<このPCのIP>:19132` に接続します
（Docker で動かしている場合は LAN のゲーム一覧に出ないので、サーバーとして追加してください）。

### `upgrade`

最新の安定版 BDS を調べ、次をまとめて更新します。

- `addon.config.json` の `minecraftVersion` と `bds.version`
- `package.json` の `@minecraft/*`
- 依存の再インストールと、マニフェストの再同期

| オプション     | 説明                                     |
| -------------- | ---------------------------------------- |
| `--dry-run`    | 変更内容を表示するだけ                   |
| `--no-install` | パッケージマネージャのインストールを省略 |

### `doctor`

次をチェックし、問題があれば exit 1 で終了します。

- Node.js
- 依存パッケージ
- 設定とマニフェスト
- セットアップ済みかどうか
- デプロイ先フォルダ
- BDS の実行方法（macOS では Docker）
- BDS のキャッシュ

## 設定

### `addon.config.json`

| キー                      | 説明                                                                          |
| ------------------------- | ----------------------------------------------------------------------------- |
| `name`                    | フォルダ名・ファイル名の元。パックは `<name>_BP` / `<name>_RP` としてデプロイ |
| `displayName`             | セットアップ時にパック名として使う名前                                        |
| `namespace`               | 自分の namespace（`<namespace>:hello`）。コードでは `ADDON_NAMESPACE`         |
| `minecraftVersion`        | `min_engine_version` に書き込まれる値。`upgrade` で更新                       |
| `build.minify`            | 本番ビルドを minify するか（既定 `false`。エラーを読みやすく保つため）        |
| `bds.version`             | テストと `bds start` で使う BDS。`upgrade` で更新                             |
| `bds.serverProperties`    | `bds start` 用の追加の `server.properties`（例：`{"gamemode": "creative"}`）  |
| `test.startupTimeoutSec`  | サーバー起動を待つ最大秒数（既定 180）                                        |
| `test.smokeSettleSec`     | スモークテストで起動後も動かし続ける秒数（既定 10）                           |
| `test.gametestTimeoutSec` | GameTest 全体の最大秒数（既定 300）                                           |
| `test.ignoreLogPatterns`  | スモークテストで失敗扱いにしないログ行の正規表現                              |

パックのバージョンは `package.json` の `version` です。マニフェストのバージョンは手で書き換えず、`sync` に任せてください。

### `.env`

マシンごとの設定は `.env.example` を `.env`（git 管理外）にコピーして書きます。

| 変数               | 説明                                                      |
| ------------------ | --------------------------------------------------------- |
| `DEPLOY_TARGET`    | `dev` / `deploy` の既定のデプロイ先                       |
| `DEPLOY_PATH`      | `DEPLOY_TARGET=custom` のときの `com.mojang` フォルダ     |
| `BDS_RUNTIME`      | `docker` にすると、ネイティブで動く環境でも Docker を使う |
| `BDS_DOWNLOAD_URL` | BDS のダウンロード URL を上書き                           |

## 開発の流れ

**Windows** — `npm run dev` を実行します。ワールドを作って BP と RP を有効にし（BP を有効にすれば RP も依存関係として一緒に入ります）、
スクリプトを変えたら `/reload` します。マニフェストの変更やファイルの追加は、ワールドを開き直さないと反映されないことがあります。

**WSL** — Windows と同じです。Windows 側の `%APPDATA%` は CLI が自動で見つけます。ファイル監視を速くするため、
リポジトリは Linux 側のファイルシステムに置いてください。

**macOS / Linux** — `npm run dev -- --target bds` を実行します。パックを入れた専用サーバーがローカルで起動し、
スクリプトの変更は自動で reload されます。同じネットワークの Windows PC、ゲーム機、スマホから `<このPCのIP>:19132` に接続できます。
クライアントがなくても、`npm test` で動作を確認できます。

**別のマシンのゲームへデプロイする場合** — 相手の `com.mojang` フォルダを共有またはマウントし、
`DEPLOY_TARGET=custom` と `DEPLOY_PATH` を設定します。

## コードを書く

- `src/main.ts` がエントリポイントです。機能は `src/features/` に、純粋なロジックは `src/lib/`（テストしやすい）に置きます。
- コンパイル時定数として `ADDON_NAMESPACE`、`ADDON_VERSION`、`ADDON_DEV` が使えます（`src/env.d.ts` 参照）。
- 翻訳するテキストは `packs/RP/texts/*.lang` に書きます。キーには namespace を付けます（`setup` が書き換えます）。
- **配布するパックでは stable API だけを使います。** BP / RP のマニフェストが `-beta` のモジュールに依存していると `check` が失敗します。
  プレイヤーに実験的機能を有効にさせることになるためです。beta API はテストパックでのみ使えます。
- ほかのネイティブモジュール（例：`@minecraft/server-ui`）を追加する手順：
  1. `npm i -D --save-exact @minecraft/server-ui@<version>` でインストールする
  2. `packs/BP/manifest.json` の dependencies に `{ "module_name": "@minecraft/server-ui", "version": "…" }` を追加する
  3. `npm run sync` を実行すると、正しいバージョンが入る

  マニフェストへの追加を忘れると、ビルドが失敗して教えてくれます。

- 通常の npm ライブラリ（例：`@minecraft/math`、`@minecraft/vanilla-data`）は `main.js` にバンドルされます。

## テスト

### スモークテスト

**本番用**のパックだけを入れて（実験的機能なし）BDS を起動し、起動後しばらく動かします。次のどれかがあれば失敗です。

- ビヘイビアーパックがパックスタックに入っていない
- `ERROR` 行が出た（スクリプトの例外、JSON の破損、不明なコンポーネントなど）
- 設定したパックが見つからない

無害だとわかっている行は `test.ignoreLogPatterns` で除外できます。

### GameTest

テストは `test/gametest/*.test.ts` に書き、`test/gametest/index.ts` から import します。テストは本体とは別の
**テスト専用**ビヘイビアーパックにバンドルされます。このパックは `@minecraft/server-gametest`（beta）に依存するので、パッケージやリリースには含めません。

```ts
import { normalizeName } from "../../src/lib/greeting";
import { assertEqual, gameTest, unitTest } from "./framework";

// ロジックのテスト：アサーションが失敗しなければ成功
unitTest("greeting", "trims_whitespace", (test) => {
  assertEqual(test, normalizeName("  Alex  ", "Steve"), "Alex");
});

// ワールドのテスト：空の 8×8×8 アリーナで実行し、succeed* / fail で終える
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

`gameTest()` / `unitTest()` は各テストについて次のことを行います。

- 生成した空の構造物（`<namespace>_test:arena`）の中に配置する
- `addon` タグ（と指定したタグ）を付ける
- 既定のタイムアウトを 100 tick にする

一部だけ実行したいときは `npm run test:gametest -- --tag physics` のようにします。

実行の流れは次のとおりです。

1. BDS を一度起動してフラットワールドを作り、止める
2. `level.dat` を書き換えて **Beta API** の実験的機能を有効にする（`server.properties` では設定できないため）
3. もう一度起動して `gametest runset addon` を送る
4. ログの `onTestPassed` / `onTestFailed` を集計する

終わらなかったテストはタイムアウトとして報告します。

## CI / リリース / バージョン追従

| ワークフロー  | きっかけ             | 内容                                                                                                                                       |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `ci.yml`      | `main` への push、PR | `check` → スモークテスト → GameTest → `package`。テスト結果とパッケージを成果物としてアップロード                                          |
| `release.yml` | `v*.*.*` タグ        | タグと `package.json` のバージョン一致を確認 → `check` → `test` → `package` → リリースノート生成 → GitHub Release を作成してファイルを添付 |
| `upgrade.yml` | 毎日 + 手動          | `upgrade` を実行し、変更があれば `check` と `test` を実行して結果付きの PR を作成                                                          |

BDS のダウンロードはバージョンごとにキャッシュします。npm か pnpm かは lockfile から自動で判定します。

### リリースの公開

```sh
npm version patch          # minor / major / 1.2.0 も可。package.json を上げ、マニフェストを同期し、コミットとタグを作成
git push --follow-tags     # release.yml がビルド・テストして公開
```

ハイフン付きのタグ（`v1.2.0-beta.1`）はプレリリースになります。リリースノートには前回のタグからのコミットが種類ごとに並びます
（[`release-notes`](#release-notes) 参照）。コミットメッセージを `feat: …` / `fix: …` の形で書くと読みやすくなります。

### Minecraft の自動追従

`upgrade.yml` を動かすには、リポジトリの設定を 1 つ変える必要があります：**Settings → Actions → General → Workflow permissions →
「Allow GitHub Actions to create and approve pull requests」** をオンにします。

既定の `GITHUB_TOKEN` で作った PR では、ほかのワークフロー（CI）が動きません。そのため upgrade ワークフローは自分でチェックとテストを実行し、
結果を PR 本文に書きます。この PR でも CI を動かしたい場合は、Fine-grained の個人アクセストークン
（contents と pull requests の read & write）を `UPGRADE_PR_TOKEN` というシークレットに登録してください。

ほかの依存（TypeScript、ESLint、Actions など）は Dependabot が毎週更新します（`.github/dependabot.yml`）。
`@minecraft/*` はゲームのバージョンと一緒に動かす必要があるので、Dependabot の対象からは外しています。

## デバッグ

`.vscode/launch.json` は **Minecraft Bedrock Debugger** 拡張機能（`.vscode/extensions.json` で推奨）向けに設定済みです。

1. `npm run dev` を実行（開発ビルドにはソースマップが含まれます）
2. VS Code で **Attach to Minecraft** を開始
3. ゲーム内で `/script debugger connect` を実行

ソースマップがあるので、`src/*.ts` に置いたブレークポイントがそのまま効きます。

## pnpm を使う場合

- `npm run setup` で pnpm を選ぶ（または `--pm pnpm`）と、`package-lock.json` を消し、`packageManager` を設定してインストールします。
- スクリプトは **`pnpm run <script>`** の形で実行してください。`setup`、`deploy`、`upgrade`、`doctor` は pnpm の組み込みコマンドと名前がぶつかります。
- `pnpm-workspace.yaml`（npm では無視されます）で、`@minecraft/*` を pnpm 11 の「公開後 24 時間は入れない」制限から外し、esbuild のインストールスクリプトを許可しています。
- CI は `pnpm-lock.yaml` を見つけると自動で pnpm を使います。

## トラブルシューティング

| 症状                                                                         | 対処                                                                                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `Deploy target "windows" needs Windows (or WSL)`                             | macOS / Linux では `--target bds` か `custom` を使ってください。                                             |
| ゲームにパックが表示されない                                                 | `npm run doctor` でパスを確認。初回デプロイ後は一度ゲームを再起動してください。                              |
| `requesting dependency on [...] but the Beta APIs experiment is not enabled` | 配布パックが beta API を使っています。stable 版にしてください（`check` が検出します）。                      |
| BDS のダウンロードに失敗する                                                 | URL が変わった可能性があります。`BDS_DOWNLOAD_URL` を設定するか `npm run upgrade` を実行してください。       |
| Docker での初回テストがタイムアウトする                                      | x86-64 のエミュレーションは遅いので、`test.startupTimeoutSec` を増やしてください。                           |
| `Docker is required…`                                                        | Docker Desktop（または OrbStack / Colima）をインストールして起動してください。                               |
| 無害なログ行でスモークテストが失敗する                                       | `test.ignoreLogPatterns` に正規表現を追加してください。                                                      |
| `Setup has already been run`                                                 | 意図した動作です（再実行すると UUID が変わります）。`--force` は新しいプロジェクトのときだけ使ってください。 |

## ライセンス

このテンプレートは [CC0 1.0](LICENSE) で公開しています。用途を問わず自由に使え、クレジット表記も不要です。
自分のプロジェクトでは、必要に応じてライセンスを差し替えてください。

テストでは [Bedrock Dedicated Server](https://www.minecraft.net/download/server/bedrock) をダウンロードします。BDS を使うことで、
[Minecraft エンドユーザー使用許諾契約](https://www.minecraft.net/eula)と[プライバシーポリシー](https://go.microsoft.com/fwlink/?LinkId=521839)に同意したことになります。
このプロジェクトは Mojang および Microsoft とは関係ありません。
