import test from "node:test";
import assert from "node:assert/strict";
import { workflow, predict, replay, runCase } from "../src/engine.js";
import { diagnose } from "../src/github.js";
import { exec } from "../src/io.js";
const flow = (on) =>
  workflow("ci.yml", "on: " + on + "\njobs: { build: { runs-on: linux } }");
const base = flow("[pull_request, merge_group]");
const next = flow(
  "{pull_request: {branches: ['main'], paths: ['src/**', '!src/docs/**', 'src/docs/api.md']}}",
);
for (const [name, f, s, state] of [
  ["ordered exclusions", next, { files: ["src/docs/readme.md"] }, "SKIP"],
  ["reinclude", next, { files: ["src/docs/api.md"] }, "RUN"],
  ["mixed", next, { files: ["README", "src/.env"] }, "RUN"],
  ["wrong target", next, { branch: "dev" }, "SKIP"],
  ["merge queue", base, { event: "merge_group" }, "RUN"],
  ["no trigger", next, { event: "merge_group" }, "SKIP"],
  ["skip marker", base, { message: "change [skip ci]" }, "SKIP"],
  ["default activity", base, { action: "closed" }, "SKIP"],
  [
    "explicit activity",
    flow("{pull_request: {types: [closed]}}"),
    { action: "closed" },
    "RUN",
  ],
  ["tag only", flow("{push: {tags: ['v*']}}"), { event: "push" }, "SKIP"],
  [
    "tag push",
    flow("{push: {tags: ['v*']}}"),
    { event: "push", tag: "v1" },
    "RUN",
  ],
  ["missing data", next, {}, "UNKNOWN"],
  ["file limit", next, { files: Array(301).fill("src/a") }, "UNKNOWN"],
  [
    "ignore",
    flow("{pull_request: {paths-ignore: ['docs/**']}}"),
    { files: ["docs/a"] },
    "SKIP",
  ],
  [
    "mixed ignore",
    flow("{pull_request: {paths-ignore: ['docs/**']}}"),
    { files: ["docs/a", "app"] },
    "RUN",
  ],
])
  test(name, () => assert.equal(predict([f], s).workflows[0].state, state));
const docs = { name: "docs", files: ["README"], required: ["build"] };
test("reports newly lost check", () => {
  const row = replay([base], [next], [docs]).cases[0];
  assert.equal(row.risks[0].state, "AT_RISK");
  assert.equal(row.changes[0].to, "SKIP");
});
test("detects assertion failure", () =>
  assert.equal(
    runCase([next], { ...docs, expect: { "ci.yml": "RUN" } }).failures.length,
    2,
  ));
test("rejects missing event", () =>
  assert.throws(() => workflow("bad", "jobs: {}")));
test("missing branch permissions do not invent approval", () => {
  const api = (url) => {
    if (url === "pulls/1")
      return {
        number: 1,
        head: { sha: "abc" },
        base: { ref: "main" },
        state: "open",
        mergeable: false,
      };
    if (url.includes("/files?")) return [{ filename: "readme" }];
    if (url.startsWith("rules/"))
      return [
        { parameters: { required_status_checks: [{ context: "build" }] } },
      ];
    if (url.includes("/check-runs"))
      return { check_runs: [{ name: "build", conclusion: "failure" }] };
    throw Error("unavailable");
  };
  const d = diagnose(api, 1);
  assert.ok(d.warnings.length);
  assert.deepEqual(d.blocks, ["Git merge conflict", "build · failure"]);
});
test("CLI reads local CI", () =>
  assert.equal(
    JSON.parse(
      exec(process.execPath, "src/cli.js", "predict", "--json", "--files", "a"),
    ).workflows.find((w) => w.file === "tests.yml").state,
    "RUN",
  ));
