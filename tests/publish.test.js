import { test } from "node:test";
import assert from "node:assert/strict";
import { links, prepare } from "../scripts/publish.js";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const start = "## Workflow lab and VS Code\n\n[Download](local)";
const pages = "https://checkflow-wareeday-123.pages.dev/";
const listing =
  "https://marketplace.visualstudio.com/items?itemName=Wareeday.checkflow";
test("README updates preserve downloads and both destinations on retries", () => {
  const result = links(links(start, { pages }), { listing });
  assert.match(result, /Open dashboard/);
  assert.match(result, /VS Code Marketplace/);
  assert.ok(result.endsWith("[Download](local)"));
  assert.equal(links(result, { pages, listing }), result);
  assert.equal(links(links(start, { listing }), { pages }), result);
});
test("No credentials leave the README unchanged", () => {
  const text = readFileSync("README.md", "utf8");
  assert.equal(links(text, {}), text);
});
test("Reject unexpected service hosts", () => {
  assert.throws(() =>
    links(start, { pages: "https://checkflow-wareeday.pages.dev.other.org/" }),
  );
  assert.throws(() => links(start, { listing: "https://example.org" }));
});
test("Release staging refuses modified HTML", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "publish-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "checkflow.html"), "private snapshot");
  assert.throws(() => prepare(dir, "html"), /checksum/);
});
