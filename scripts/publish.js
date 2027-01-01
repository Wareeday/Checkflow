import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdtempSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import release from "../.github/checkflow-release.json" with { type: "json" };

const project = "checkflow-wareeday";
const marketplace =
  "https://marketplace.visualstudio.com/items?itemName=Wareeday.checkflow";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: "utf8", ...opts });

export function prepare(dir, kind) {
  const file =
    kind === "html" ? "checkflow.html" : `checkflow-${release.version}.vsix`;
  const path = join(dir, file);
  const data = readFileSync(path);
  if (hash(data) !== release[kind])
    throw Error("Unexpected release checksum: " + file);
  if (kind === "vsix") {
    const manifest = JSON.parse(
      run("unzip", ["-p", path, "extension/package.json"]),
    );
    if (
      manifest.publisher !== "Wareeday" ||
      manifest.name !== "checkflow" ||
      manifest.version !== release.version
    )
      throw Error("Unexpected extension identity");
    return path;
  }
  if (!/<script [^>]*id="data"[^>]*>\s*null\s*<\/script>/.test(data.toString()))
    throw Error("Only the public demo can be deployed");
  const site = mkdtempSync(join(tmpdir(), "checkflow-pages-"));
  writeFileSync(join(site, "index.html"), data);
  writeFileSync(
    join(site, "_headers"),
    "/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Cache-Control: public, max-age=0, must-revalidate\n",
  );
  return site;
}
async function download(kind) {
  const dir = mkdtempSync(join(tmpdir(), "checkflow-release-"));
  const file =
    kind === "html" ? "checkflow.html" : `checkflow-${release.version}.vsix`;
  const response = await fetch(
    `https://github.com/Wareeday/Checkflow/releases/download/v${release.version}/${file}`,
    { signal: AbortSignal.timeout(60000) },
  );
  if (!response.ok)
    throw Error("GitHub release download HTTP " + response.status);
  writeFileSync(join(dir, file), Buffer.from(await response.arrayBuffer()));
  return prepare(dir, kind);
}
async function waitFor(url, validate) {
  for (let i = 0; i < 24; i++) {
    try {
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok && validate(Buffer.from(await response.arrayBuffer())))
        return;
    } catch {
      /* Allow time for DNS and edge propagation. */
    }
    if (i !== 23) await delay(10000);
  }
  throw Error(
    "Public verification pending for " + url + ". Retry after propagation.",
  );
}
async function pages() {
  const site = await download("html");
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!/^[a-f0-9]{32}$/i.test(account || ""))
    throw Error("Check CLOUDFLARE_ACCOUNT_ID");
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects`;
  const headers = {
    Authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN,
    "Content-Type": "application/json",
  };
  let res = await fetch(endpoint + "/" + project, { headers });
  if (res.status === 404) {
    res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: project, production_branch: "main" }),
    });
  }
  if (!res.ok)
    throw Error(
      "Cloudflare Pages API HTTP " +
        res.status +
        ". Check Pages Edit permission and account ID.",
    );
  const { result } = await res.json();
  if (
    result.name !== project ||
    result.production_branch !== "main" ||
    result.source ||
    !/^checkflow-wareeday(?:-[a-z0-9]+)?\.pages\.dev$/.test(result.subdomain)
  )
    throw Error("Unexpected Cloudflare Pages project configuration");
  if (
    result.canonical_deployment &&
    !result.canonical_deployment.deployment_trigger?.metadata?.commit_message?.startsWith(
      "CheckFlow public demo v",
    )
  )
    throw Error("Refusing to replace an unrelated Pages deployment");
  run(
    "wrangler",
    [
      "pages",
      "deploy",
      site,
      "--project-name",
      project,
      "--branch",
      "main",
      "--commit-message",
      "CheckFlow public demo v" + release.version,
    ],
    { stdio: "inherit" },
  );
  const url = "https://" + result.subdomain + "/";
  await waitFor(url, (body) => hash(body) === release.html);
  return url;
}
async function publishExtension() {
  const path = await download("vsix");
  run("vsce", ["publish", "--packagePath", path, "--skip-duplicate"], {
    stdio: "inherit",
  });
  await waitFor(
    marketplace,
    (body) =>
      /checkflow/i.test(body.toString()) && /wareeday/i.test(body.toString()),
  );
  return marketplace;
}
export function links(text, { pages, listing }) {
  if (
    pages &&
    !/^https:\/\/checkflow-wareeday(?:-[a-z0-9]+)?\.pages\.dev\/$/.test(pages)
  )
    throw Error("Unexpected dashboard URL");
  if (listing && listing !== marketplace)
    throw Error("Unexpected Marketplace URL");
  const anchor = "## Workflow lab and VS Code\n\n";
  if (!text.includes(anchor)) throw Error("Missing README section");
  const current = text.split(anchor)[1].split("\n")[0];
  const saved =
    current.startsWith("[Open dashboard]") ||
    current.startsWith("[VS Code Marketplace]")
      ? current
      : "";
  const dashboard = pages || saved.match(/\[Open dashboard\]\(([^)]+)\)/)?.[1];
  const extension =
    listing || saved.match(/\[VS Code Marketplace\]\(([^)]+)\)/)?.[1];
  const line = [
    dashboard && `[Open dashboard](${dashboard})`,
    extension && `[VS Code Marketplace](${extension})`,
  ]
    .filter(Boolean)
    .join(" · ");
  if (!line) return text;
  return text.replace(
    anchor + (saved ? saved + "\n\n" : ""),
    anchor + line + "\n\n",
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const target = process.argv[2];
  if (target === "links") {
    const readme = readFileSync("README.md", "utf8");
    writeFileSync(
      "README.md",
      links(readme, {
        pages: process.env.PAGES_URL,
        listing: process.env.LISTING_URL,
      }),
    );
  } else {
    if (!["pages", "marketplace"].includes(target))
      throw Error("Unknown destination");
    const url = await (target === "pages" ? pages() : publishExtension());
    console.log("Verified", url);
    if (process.env.GITHUB_OUTPUT)
      appendFileSync(process.env.GITHUB_OUTPUT, "url=" + url + "\n");
  }
}
