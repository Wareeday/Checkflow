import { workflow, predict, replay } from "../src/engine.js";
const $ = (id) => document.getElementById(id);
const vs = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
const demo = () => {
  const current = [
    workflow(
      "frontend.yml",
      `name: Frontend CI
on:
  pull_request:
    paths: ['web/**']
  push:
    branches: [main]
jobs:
  lint: {}
  build: {needs: lint}
  tests: {needs: build}
  preview: {needs: build, if: 'always()'}`,
    ),
    workflow(
      "backend.yml",
      `name: Backend CI
on: {pull_request: {paths: ['api/**']}}
jobs: {api: {name: API tests}}`,
    ),
    workflow(
      "quality.yml",
      `name: Code quality
on: [pull_request, merge_group, push]
jobs: {format: {}, types: {}}`,
    ),
    workflow(
      "docs.yml",
      `name: Documentation
on: {pull_request: {paths: ['docs/**']}}
jobs: {links: {}}`,
    ),
    workflow(
      "release.yml",
      `name: Release
on: {push: {tags: ['v*']}}
jobs: {publish: {}}`,
    ),
  ];
  const before = structuredClone(current);
  before[1].events.pull_request = {};
  return {
    name: "example / storefront",
    current,
    before,
    files: ["web/cart.ts", "web/cart.test.ts", "docs/checkout.md"],
    head: "feature/checkout",
    branch: "main",
    base: "sample baseline",
    required: ["API tests", "format"],
    cases: [
      { name: "Docs update", files: ["docs/start.md"] },
      { name: "API changes", files: ["api/router.ts"] },
    ],
  };
};
let initial = JSON.parse($("data").textContent) || demo();
let data,
  tab,
  filter = "All",
  opened = new Set(),
  saved = [],
  report;
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function box(cls, ...children) {
  const node = el("div", undefined, cls);
  node.append(...children);
  return node;
}
function badge(state) {
  const color = {
    RUN: "good",
    SKIP: "muted",
    AT_RISK: "warn",
    TRIGGERED: "good",
    success: "good",
    failure: "warn",
    UNKNOWN: "warn",
  };
  return el(
    "span",
    {
      RUN: "✓ Run",
      SKIP: "– Skip",
      AT_RISK: "At risk",
      TRIGGERED: "Triggered",
      UNKNOWN: "Unknown",
    }[state] || state,
    "badge " + (color[state] || ""),
  );
}
const row = (...children) => box("row", ...children);
const identity = (title, description) =>
  box("identity", el("h3", title), el("p", description));
function panel(title, control) {
  return box("panel", row(el("h2", title), ...(control ? [control] : [])));
}
function metric(title, value, max, color = "on") {
  const strip = box("strip");
  for (let i = 0; i < 12; i++)
    strip.append(
      el(
        "i",
        undefined,
        i < Math.round((value / Math.max(1, max)) * 12) ? color : "",
      ),
    );
  return box("metric", title, el("b", value, color), strip);
}
const lines = (id) =>
  $(id)
    .value.split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
function scenario() {
  const event = $("event").value;
  return {
    event,
    branch: $("branch").value.trim() || "main",
    files: lines("paths"),
    action: $("action").value,
    required: lines("required"),
    message: $("message").value,
    tag: event === "push" ? $("tag").value.trim() : "",
  };
}
function load(s) {
  $("event").value = s.event || "pull_request";
  $("branch").value = s.branch || data.branch || "main";
  $("action").value = s.action || "opened";
  $("tag").value = s.tag || "";
  $("paths").value = s.files.join("\n");
  $("required").value = (s.required || data.required || []).join("\n");
  $("message").value = s.message || "";
  tab = "Overview";
  filter = "All";
  render();
}
function reset() {
  data = initial;
  saved = [];
  opened = new Set(data.current.slice(0, 1).map((f) => f.file));
  $("project").textContent = data.name;
  $("subtitle").textContent = data.head
    ? "Compare " + data.head + " with " + data.base
    : "Simulate events using your imported workflows.";
  $("mode").textContent = vs
    ? "VS Code workspace"
    : data.head === "feature/checkout" && data.name === "example / storefront"
      ? "Demo workspace"
      : "Offline workspace";
  document.querySelector("[data-tab=PR]").hidden = !data.pr;
  $("error").hidden = true;
  load(data);
}
function graph(jobs) {
  const graph = box("graph");
  let pending = [...jobs];
  const done = new Set();
  while (pending.length) {
    const layer = pending.filter((j) => j.needs.every((id) => done.has(id)));
    if (!layer.length) {
      graph.append(el("p", "Unresolved or cyclic dependencies."));
      break;
    }
    const group = box("layer");
    for (const j of layer) {
      const node = box("job", j.name);
      if (j.needs.length)
        node.append(el("small", "Needs " + j.needs.join(", ")));
      if (j.conditional || j.dynamic)
        node.append(
          el(
            "small",
            [j.conditional && "Conditional", j.dynamic && "Dynamic"]
              .filter(Boolean)
              .join(" · "),
          ),
        );
      group.append(node);
      done.add(j.id);
    }
    if (graph.children.length) graph.append(el("span", "→", "arrow"));
    graph.append(group);
    pending = pending.filter((j) => !done.has(j.id));
  }
  return graph;
}
function overview(result) {
  const { workflows: ws, required } = result;
  const runs = ws.filter((w) => w.state === "RUN").length;
  const risks = required.filter((r) => r.state === "AT_RISK").length;
  const results = $("results");
  results.append(
    box(
      "metrics",
      metric("Will run", runs, ws.length, "good"),
      metric("Skipped", ws.filter((w) => w.state === "SKIP").length, ws.length),
      metric("At-risk checks", risks, required.length, "warn"),
    ),
  );
  if (required.length) {
    const checks = panel("Required checks");
    for (const r of required)
      checks.append(row(identity(r.name, r.reason), badge(r.state)));
    results.append(checks);
  }
  const select = el("select");
  select.setAttribute("aria-label", "Filter workflows");
  for (const key of ["All", "RUN", "SKIP", "UNKNOWN"])
    select.add(new Option(key === "All" ? "All workflows" : key, key));
  select.value = filter;
  select.onchange = () => {
    filter = select.value;
    render();
  };
  const list = panel("Workflows · " + ws.length, select);
  for (const w of ws.filter((w) => filter === "All" || w.state === filter)) {
    const details = el("details");
    const summary = el("summary");
    summary.append(
      box("identity", el("h3", w.name), el("code", w.file)),
      badge(w.state),
    );
    const body = box("detail", el("p", w.reason), graph(w.jobs));
    details.append(summary, body);
    details.open = opened.has(w.file);
    details.ontoggle = () => {
      if (details.isConnected)
        details.open ? opened.add(w.file) : opened.delete(w.file);
    };
    list.append(details);
  }
  if (list.children.length === 1) list.append(row("No matching workflows."));
  results.append(list);
}
function coverage(s) {
  const panelNode = panel("Trigger coverage by file");
  for (const file of s.files) {
    const ws = predict(data.current, { ...s, files: [file] }).workflows;
    const names = ws.filter((w) => w.state === "RUN").map((w) => w.file);
    const unknown = ws.filter((w) => w.state === "UNKNOWN");
    panelNode.append(
      row(
        identity(
          file,
          (names.join(", ") || "No matching workflow") +
            (unknown.length ? " · " + unknown.length + " unknown" : ""),
        ),
        badge(names.length ? "RUN" : unknown.length ? "UNKNOWN" : "SKIP"),
      ),
    );
  }
  if (!s.files.length)
    panelNode.append(row("Enter changed files to see individual matches."));
  $("results").append(panelNode);
}
function compare(s) {
  const cases = [
    { ...s, name: "Current scenario" },
    ...saved,
    ...(data.cases || []).map((c) => ({ ...c, required: s.required })),
  ];
  const comparison = replay(data.before, data.current, cases);
  const list = panel("Replay against " + data.base);
  list.append(
    row(
      "Predicted workflow runs",
      el("b", comparison.previousRuns + " → " + comparison.nextRuns),
    ),
  );
  comparison.cases.forEach((c, i) => {
    const body = box("identity", el("h3", c.name));
    if (!c.changes.length) body.append(el("p", "No trigger changes"));
    for (const diff of c.changes)
      body.append(
        el(
          "p",
          diff.file + " · " + diff.from + " → " + diff.to + " · " + diff.reason,
        ),
      );
    for (const risk of c.risks)
      body.append(el("p", "Review required check · " + risk.name));
    const button = el("button", "Inspect");
    button.onclick = () => load(cases[i]);
    list.append(row(body, button));
  });
  $("results").append(list);
  report.comparison = comparison;
}
function pr() {
  const p = data.pr;
  const list = panel("PR #" + p.pr + " · " + p.mergeState);
  list.append(
    row("Captured head " + p.sha.slice(0, 8), p.approvals + " approvals"),
  );
  for (const message of [...p.blocks, ...p.warnings]) list.append(row(message));
  for (const c of p.observed) list.append(row(c.name, badge(c.state)));
  $("results").append(list);
}
function render() {
  const s = scenario();
  $("tagLabel").hidden = s.event !== "push";
  $("activity").hidden = !s.event.startsWith("pull_request");
  $("branchLabel").hidden = !!s.tag || s.event === "merge_group";
  $("branchLabel").firstElementChild.textContent =
    s.event === "push" ? "Pushed branch" : "Target branch";
  $("pathsLabel").hidden = !!s.tag || s.event === "merge_group";
  $("messageLabel").hidden = !["push", "pull_request"].includes(s.event);
  for (const btn of document.querySelectorAll("nav button"))
    btn.setAttribute("aria-current", btn.dataset.tab === tab);
  $("results").replaceChildren();
  report = null;
  try {
    const result = predict(data.current, s);
    report = { scenario: s, ...result };
    if (tab === "Overview") overview(result);
    if (tab === "Coverage") coverage(s);
    if (tab === "Replay") compare(s);
    if (tab === "PR") {
      pr();
      report = { pr: data.pr };
    }
  } catch (e) {
    $("results").append(row("Unable to analyze workflows: " + e.message));
  }
}
for (const btn of document.querySelectorAll("nav button"))
  btn.onclick = () => {
    tab = btn.dataset.tab;
    render();
  };
document.querySelector(".form").oninput = render;
$("save").onclick = () => {
  saved.unshift({
    ...scenario(),
    name: "Saved scenario " + (saved.length + 1),
  });
  tab = "Replay";
  render();
};
$("reset").onclick = reset;
$("upload").onclick = () => $("files").click();
$("files").onchange = async () => {
  try {
    const files = [...$("files").files];
    if (!files.length) return;
    if (files.length > 100 || files.some((f) => f.size > 1024 * 1024))
      throw Error("Choose up to 100 files under 1 MiB each.");
    const current = await Promise.all(
      files.map(async (f) => workflow(f.name, await f.text())),
    );
    if (new Set(current.map((w) => w.file)).size !== current.length)
      throw Error("Choose files with distinct names.");
    predict(current, scenario());
    if (data.base === "sample baseline") {
      data = {
        ...data,
        before: current,
        base: "first import",
        cases: [],
        required: [],
      };
      saved = [];
      $("required").value = "";
      $("paths").value = "";
    }
    data = { ...data, name: "Imported workflows", current, head: null };
    $("project").textContent = data.name;
    $("mode").textContent = "Local import";
    $("subtitle").textContent =
      "Replay compares imported workflows with " + data.base + ".";
    $("error").hidden = true;
    opened = new Set([current[0].file]);
    filter = "All";
    tab = "Overview";
    render();
  } catch (e) {
    $("error").textContent = e.message;
    $("error").hidden = false;
  } finally {
    $("files").value = "";
  }
};
$("export").onclick = () => {
  if (!report) return;
  if (vs) return vs.postMessage({ type: "export", report });
  const a = el("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  a.download = "checkflow-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
if (vs) {
  $("upload").hidden = true;
  window.addEventListener("message", (e) => {
    if (e.data?.type === "snapshot") {
      const prior = scenario();
      const followFiles = $("paths").value === initial.files.join("\n");
      const followBranch = prior.branch === initial.branch;
      const followPolicy = $("required").value === initial.required.join("\n");
      initial = e.data.data;
      data = initial;
      if (followFiles) $("paths").value = initial.files.join("\n");
      if (followBranch) $("branch").value = initial.branch;
      if (followPolicy) $("required").value = initial.required.join("\n");
      $("subtitle").textContent = "Compare " + data.head + " with " + data.base;
      render();
    }
  });
}
reset();
if (vs && report) vs.postMessage({ type: "ready" });
