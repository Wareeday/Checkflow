#!/usr/bin/env node
import { dashboard } from "./dashboard.js";
import { Command } from "commander";
import fs from "node:fs";
import { parse, stringify } from "yaml";
import { flows, changes, git } from "./io.js";
import { predict, replay, runCase } from "./engine.js";
import { github, diagnose, scenario, history } from "./github.js";
import pkg from "../package.json" with { type: "json" };

const cli = new Command("checkflow")
  .version(pkg.version)
  .description("Explain pull request checks and test workflow changes")
  .option("--json", "machine-readable output");
function output(data, lines) {
  console.log(
    cli.opts().json
      ? JSON.stringify(data, null, 2)
      : lines.join("\n").replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ""),
  );
}
function report(data) {
  return [
    ...data.workflows.map(
      (w) => `${w.state.padEnd(9)} ${w.file} · ${w.reason}`,
    ),
    ...data.required.map((r) => `${r.state}  ${r.name} · ${r.reason}`),
  ];
}
function count(n) {
  if (!/^[1-9]\d*$/.test(n)) throw Error("Positive integer required");
  return Number(n);
}
const local = () => {
  const all = flows();
  if (!all.length)
    throw Error("No workflows. Run at repository root or use examples/.");
  return all;
};
function cases(file) {
  const list = parse(fs.readFileSync(file, "utf8")).scenarios;
  if (!Array.isArray(list) || !list.length)
    throw Error("Expected non-empty scenarios list");
  return list;
}
cli
  .command("predict")
  .description("Evaluate local workflow triggers")
  .option("--event <type>", "event name", "pull_request")
  .option("--action <name>")
  .option("--branch <name>", "target branch or push ref", "main")
  .option("--tag <name>")
  .option("--message <text>")
  .option("--base <ref>", "Git comparison ref")
  .option("--files <paths...>")
  .option("--required <names...>")
  .action((o) => {
    const data = predict(local(), {
      ...o,
      files: o.files ?? (o.tag ? [] : changes(o.base || o.branch, o.event)),
    });
    output(data, report(data));
    if (data.required.some((r) => r.state === "AT_RISK")) process.exitCode = 1;
  });
cli
  .command("why <number>")
  .description("Inspect a live pull request with GitHub CLI")
  .option("--repo <owner/repo>")
  .option("--required <names...>")
  .action((num, o) => {
    const data = diagnose(github(o.repo), count(num), o.required);
    output(data, [
      `PR #${num} · ${data.mergeState} · ${data.approvals} approvals`,
      ...data.blocks.map((b) => "BLOCK  " + b),
      ...data.warnings.map((w) => "NOTE   " + w),
      ...data.observed.map((c) => "HEAD   " + c.name + " · " + c.state),
      "",
      "Trigger estimate",
      ...report(data),
    ]);
    if (data.blocks.length) process.exitCode = 1;
  });
cli
  .command("test [file]")
  .description("Assert trigger outcomes from a scenario file")
  .action((file = ".checkflow.yml") => {
    const all = local(),
      results = cases(file).map((s) => runCase(all, s));
    output(
      results,
      results.map(
        (r) =>
          (r.failures.length ? "FAIL" : "PASS") +
          "  " +
          r.name +
          " " +
          r.failures.join("; "),
      ),
    );
    if (results.some((r) => r.failures.length)) process.exitCode = 1;
  });
cli
  .command("capture <number>")
  .description(
    "Generate a reviewable scenario from a PR against local workflows",
  )
  .option("--repo <owner/repo>")
  .action((num, o) => {
    const api = github(o.repo);
    const s = scenario(api, api("pulls/" + count(num)));
    s.expect = Object.fromEntries(
      predict(local(), s).workflows.map((w) => [w.file, w.state]),
    );
    const data = { scenarios: [s] };
    output(data, [stringify(data)]);
  });
cli
  .command("replay")
  .description("Compare a Git revision with the working tree")
  .option("--before <ref>", "baseline", "HEAD")
  .option("--last <n>", "recent closed PRs, max 100", "10")
  .option("--cases <file>")
  .option("--repo <owner/repo>")
  .option("--required <names...>")
  .action((o) => {
    const n = count(o.last);
    if (n > 100) throw Error("Use --last 1..100");
    const before = flows(o.before),
      after = flows();
    const rows = o.cases ? cases(o.cases) : history(github(o.repo), n);
    const data = replay(
      before,
      after,
      rows.map((s) => ({
        ...s,
        required: [...(s.required || []), ...(o.required || [])],
      })),
    );
    output(data, [
      `${rows.length} cases · predicted workflow runs ${data.previousRuns} → ${data.nextRuns}`,
      ...data.cases.flatMap((s) => [
        ...s.changes.map(
          (c) => `${s.name}  ${c.file}  ${c.from} → ${c.to} · ${c.reason}`,
        ),
        ...s.risks.map(
          (c) => "REVIEW " + s.name + " " + c.name + " " + c.reason,
        ),
      ]),
    ]);
    if (data.cases.some((c) => c.risks.length)) process.exitCode = 1;
  });
cli
  .command("coverage")
  .description("List matching PR workflows for each tracked file")
  .option("--branch <name>", "base", "main")
  .action((o) => {
    const all = local(),
      rows = git("ls-files", "-z")
        .split("\0")
        .filter(Boolean)
        .map((file) => {
          const ws = predict(all, {
            files: [file],
            branch: o.branch,
          }).workflows;
          return {
            file,
            matches: ws.filter((w) => w.state === "RUN").map((w) => w.file),
            unknown: ws.filter((w) => w.state === "UNKNOWN").map((w) => w.file),
          };
        });
    output(
      rows,
      rows.map(
        (r) =>
          r.file +
          "  " +
          (r.matches.join(", ") || "NO MATCH") +
          (r.unknown.length ? " · unknown: " + r.unknown.join(", ") : ""),
      ),
    );
  });
cli
  .command("cost")
  .description("Estimate runner minutes from completed jobs")
  .option("--last <n>", "recent completed runs (1..100)", "5")
  .option("--repo <owner/repo>")
  .option("--rate <number>", "cost per minute")
  .action((o) => {
    const n = count(o.last),
      rate = Number(o.rate ?? 0);
    if (n > 100 || !Number.isFinite(rate) || rate < 0)
      throw Error("Invalid run count or rate");
    const api = github(o.repo);
    const runs = api(
      "actions/runs?status=completed&per_page=" + n,
    ).workflow_runs;
    const rows = runs.map((run) => {
      const data = api("actions/runs/" + run.id + "/jobs?per_page=100");
      const minutes = data.jobs.reduce(
        (sum, j) =>
          sum +
          (j.started_at && j.completed_at
            ? Math.max(
                0,
                Math.ceil(
                  (Date.parse(j.completed_at) - Date.parse(j.started_at)) /
                    60000,
                ),
              )
            : 0),
        0,
      );
      return {
        id: run.id,
        name: run.name,
        minutes,
        partial: data.total_count > data.jobs.length,
      };
    });
    const minutes = rows.reduce((a, b) => a + b.minutes, 0);
    output({ rows, minutes, estimate: o.rate ? minutes * rate : null }, [
      ...rows.map(
        (r) =>
          `${r.id}  ${r.name} · ${r.minutes} min${r.partial ? " (partial)" : ""}`,
      ),
      `Total: ${minutes} runner min` +
        (o.rate ? " · estimated cost " + (minutes * rate).toFixed(2) : ""),
    ]);
  });
cli
  .command("graph")
  .description("Export a Mermaid job dependency diagram")
  .action(() => {
    const lines = ["flowchart LR"];
    for (const [i, f] of local().entries()) {
      lines.push(`subgraph W${i}["${f.file.replace(/[^\w.-]/g, "_")}"]`);
      for (const j of f.jobs) {
        if (![j.id, ...j.needs].every((x) => /^[\w-]+$/.test(x)))
          throw Error("Invalid job ID");
        lines.push(`w${i}_${j.id}["${j.id}"]`);
        for (const dep of j.needs) lines.push(`w${i}_${dep} --> w${i}_${j.id}`);
      }
      lines.push("end");
    }
    output({ mermaid: lines.join("\n") }, lines);
  });
cli
  .command("dashboard")
  .description("Write an interactive, offline HTML report")
  .option("--base <ref>", "comparison revision", "HEAD")
  .option("--branch <name>", "PR target", "main")
  .option("--required <names...>")
  .option("--last <n>", "include closed PR replay cases", count)
  .option("--pr <number>", "include a live GitHub PR report", count)
  .option("-o, --output <path>", "new report file", "checkflow.html")
  .action((o) => {
    if (o.last > 100) throw Error("Use --last 1..100");
    const file = dashboard(o);
    output({ file }, [
      "Open " + file + " in a browser. Keep repository reports private.",
    ]);
  });
try {
  cli.parse();
} catch (e) {
  console.error("CheckFlow: " + e.message);
  process.exitCode = 2;
}
