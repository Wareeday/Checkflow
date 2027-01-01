import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = fs.mkdtempSync(join(tmpdir(), "cf-web-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const server = createServer((req, res) => {
  if (!["/demo", "/snapshot"].includes(req.url)) {
    res.writeHead(204);
    res.end();
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(
    fs.readFileSync(
      req.url === "/demo" ? "dist/index.html" : join(tmp, "local.html"),
    ),
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + server.address().port;
try {
  const page = await browser.newPage({
    viewport: { width: 1320, height: 920 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  await page.goto(url + "/demo");
  const text = () => page.locator("#results").innerText();
  const tab = (name) => page.locator("[data-tab=" + name + "]").click();
  assert.match(await text(), /Frontend CI/);
  assert.match(await text(), /At risk/);
  if (process.env.CF_SCREENSHOT)
    await page.screenshot({ path: process.env.CF_SCREENSHOT, fullPage: true });
  await page.fill("#paths", "api/server.ts");
  assert.match(await text(), /Triggered/);
  assert.doesNotMatch(await text(), /At risk/);
  await page.selectOption('select[aria-label="Filter workflows"]', "RUN");
  assert.doesNotMatch(await text(), /Frontend CI/);
  await tab("Coverage");
  assert.match(await text(), /backend.yml/);
  await page.click("#save");
  assert.match(await text(), /Saved scenario 1/);
  await page.locator("#results button").last().click();
  await page.selectOption("#event", "push");
  await page.fill("#tag", "v0.5");
  assert.match(await text(), /Release/);
  await page.click("#reset");
  await tab("Replay");
  assert.match(await text(), /RUN → SKIP/);
  await page.setInputFiles("#files", {
    name: "bad.yml",
    mimeType: "text/yaml",
    buffer: Buffer.from("bad: ["),
  });
  await page.locator("#error").waitFor({ state: "visible" });
  assert.ok(await page.isVisible("#error"));
  await page.setInputFiles("#files", {
    name: "test.yml",
    mimeType: "text/yaml",
    buffer: Buffer.from(
      "name: '<b>Example</b>'\non: pull_request\njobs: {test: {}}",
    ),
  });
  await page.locator("#error").waitFor({ state: "hidden" });
  assert.match(await text(), /<b>Example<\/b>/);
  assert.equal(await page.locator("summary b").count(), 0);
  const download = page.waitForEvent("download");
  await page.click("#export");
  const report = JSON.parse(
    fs.readFileSync(await (await download).path(), "utf8"),
  );
  assert.equal(report.workflows[0].file, "test.yml");
  await page.setViewportSize({ width: 375, height: 800 });
  await page.click("#reset");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const file = join(tmp, "local.html");
  execFileSync(process.execPath, ["src/cli.js", "dashboard", "-o", file]);
  await page.goto(url + "/snapshot");
  assert.match(await text(), /tests.yml/);
  assert.deepEqual(errors, []);
  console.log(
    "Browser demo, workflow filters, replay, coverage, YAML import, export, mobile and CLI snapshot passed.",
  );
} finally {
  server.close();
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
