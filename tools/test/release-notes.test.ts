import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatReleaseNotes, isNoise, normalizeRemoteUrl, parseCommit } from "../lib/release-notes.ts";

const c = (subject: string, hash = "0123456789abcdef") => ({ hash, subject });

test("parseCommit understands Conventional Commits", () => {
  assert.deepEqual(parseCommit(c("feat(ui)!: new form")), {
    ...c("feat(ui)!: new form"),
    type: "feat",
    scope: "ui",
    breaking: true,
    description: "new form",
  });
  assert.equal(parseCommit(c("Fix: typo")).type, "fix");
  assert.equal(parseCommit(c("just a message")).type, undefined);
  assert.equal(parseCommit(c("just a message")).description, "just a message");
});

test("isNoise drops version bumps and merges", () => {
  assert.ok(isNoise("1.2.3"));
  assert.ok(isNoise("v1.2.3-beta.1"));
  assert.ok(isNoise("Merge branch 'main' of github.com:x/y"));
  assert.ok(!isNoise("fix: 1.2.3 crash"));
});

describe("formatReleaseNotes", () => {
  const notes = formatReleaseNotes({
    tag: "v1.1.0",
    previousTag: "v1.0.0",
    repoUrl: "https://github.com/o/r",
    mcaddon: "my-addon-1.1.0.mcaddon",
    commits: [
      c("feat: add hello command", "aaaaaaaaaaaa"),
      c("fix(deploy): handle spaces", "bbbbbbbbbbbb"),
      c("feat!: drop old config", "cccccccccccc"),
      c("docs: update README", "dddddddddddd"),
      c("1.1.0", "eeeeeeeeeeee"),
    ],
  });

  test("groups commits by type, breaking first", () => {
    const order = ["Breaking changes", "Features", "Bug fixes", "Other changes"].map((s) => notes.indexOf(s));
    assert.ok(
      order.every((i) => i >= 0),
      notes,
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );
    assert.ok(!notes.includes("Performance"));
  });

  test("lists each commit once, with scope and link", () => {
    assert.equal(notes.split("drop old config").length, 2);
    assert.match(
      notes,
      /- \*\*deploy:\*\* handle spaces \(\[`bbbbbbb`\]\(https:\/\/github.com\/o\/r\/commit\/bbbbbbbbbbbb\)\)/,
    );
  });

  test("skips version bump commits", () => assert.ok(!notes.includes("eeeeeee")));
  test("links the full changelog", () => assert.match(notes, /compare\/v1\.0\.0\.\.\.v1\.1\.0/));
  test("explains how to install", () => assert.match(notes, /my-addon-1\.1\.0\.mcaddon/));

  test("handles first releases and empty ranges", () => {
    const first = formatReleaseNotes({ tag: "v0.1.0", commits: [c("1.0.0")] });
    assert.match(first, /No changes since the previous release/);
    assert.match(first, /First release/);
  });
});

test("normalizeRemoteUrl", () => {
  assert.equal(normalizeRemoteUrl("git@github.com:o/r.git"), "https://github.com/o/r");
  assert.equal(normalizeRemoteUrl("https://github.com/o/r.git"), "https://github.com/o/r");
  assert.equal(normalizeRemoteUrl("https://token@github.com/o/r"), "https://github.com/o/r");
  assert.equal(normalizeRemoteUrl("/local/path"), undefined);
});
