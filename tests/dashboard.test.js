import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { page } from "../src/page.js";
import { snapshot } from "../extension/workspace.js";
import { predict, replay } from "../src/engine.js";

test("Embedded Git values cannot close the page data element", () => {
  const data = { head: "</script><b>unsafe</b>$&" };
  const template = "CF_NONCE CF_NONCE CF_PAYLOAD";
  const result = page(template, data);
  const [a, b, json] = result.split(" ");
  assert.equal(a, b);
  assert.notEqual(a, page(template, data).split(" ")[0]);
  assert.doesNotMatch(json, /</);
  assert.deepEqual(JSON.parse(json), data);
});
async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "checkflow-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root });
  git("init", "-b", "main");
  fs.mkdirSync(path.join(root, ".github/workflows"), { recursive: true });
  const file = path.join(root, ".github/workflows/front.yml");
  fs.writeFileSync(file, "on: pull_request\njobs: {build: {}}");
  git("add", ".");
  git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=test@example.org",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    "start",
  );
  git("switch", "-q", "-c", "topic");
  return { root, file };
}
test("Workspace detects untracked files and a lost trigger across revisions", async (t) => {
  const { root, file } = await fixture(t);
  fs.writeFileSync(
    file,
    "on: {pull_request: {paths: ['src/**']}}\njobs: {build: {}}",
  );
  fs.writeFileSync(path.join(root, "docs.md"), "");
  const s = await snapshot(root, { branch: "main", required: ["build"] });
  assert.equal(s.base, "main");
  assert.ok(s.files.includes("docs.md"));
  assert.equal(s.head, "topic");
  assert.equal(predict(s.current, s).required[0].state, "AT_RISK");
  assert.equal(replay(s.before, s.current, [s]).cases[0].risks.length, 1);
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "src", "app.js"), "");
  const next = await snapshot(root, { branch: "main", required: ["build"] });
  assert.equal(predict(next.current, next).required[0].state, "TRIGGERED");
});
test("Explicit unknown refs surface a configuration error", async (t) => {
  const { root } = await fixture(t);
  await assert.rejects(
    snapshot(root, { base: "missing-ref", branch: "main" }),
    /comparison ref/,
  );
});
