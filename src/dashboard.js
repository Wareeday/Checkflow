import { page } from "./page.js";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { changes, flows, git } from "./io.js";
import { history, github, diagnose } from "./github.js";

export function dashboard(options) {
  let template;
  try {
    template = readFileSync(
      new URL("../dist/template.html", import.meta.url),
      "utf8",
    );
  } catch {
    throw Error("Build the dashboard first with npm run build");
  }
  const current = flows();
  if (!current.length)
    throw Error("Run in a repository with .github/workflows");
  const base = options.base;
  const api = options.pr || options.last ? github() : null;
  const data = {
    name: basename(process.cwd()),
    current,
    before: flows(base),
    base,
    branch: options.branch,
    head: git("branch", "--show-current").trim() || "HEAD",
    files: changes(base, "pull_request"),
    required: options.required || [],
    cases: options.last ? history(api, options.last) : [],
    pr: options.pr ? diagnose(api, options.pr, options.required) : null,
  };
  writeFileSync(options.output, page(template, data), {
    flag: "wx",
    mode: 0o600,
  });
  return options.output;
}
