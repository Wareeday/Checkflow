import { exec } from "./io.js";
import { predict, workflow } from "./engine.js";

export function github(repo) {
  const name =
    repo ||
    exec(
      "gh",
      "repo",
      "view",
      "--json",
      "nameWithOwner",
      "--jq",
      ".nameWithOwner",
    ).trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) throw Error("Expected OWNER/REPO");
  return (path, paginate = false) => {
    const raw = exec(
      "gh",
      "api",
      "repos/" + name + "/" + path,
      ...(paginate ? ["--paginate", "--jq", ".[] | @json"] : []),
    );
    if (paginate)
      return raw
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((s) => JSON.parse(s));
    return JSON.parse(raw);
  };
}
export function scenario(api, pr) {
  const files = api("pulls/" + pr.number + "/files?per_page=100", true);
  return {
    name: "#" + pr.number,
    event: "pull_request",
    branch: pr.base.ref,
    action: "opened",
    files: files.flatMap((f) =>
      f.previous_filename ? [f.previous_filename, f.filename] : [f.filename],
    ),
  };
}
export function history(api, n) {
  return api("pulls?state=closed&per_page=" + n).map((pr) => scenario(api, pr));
}
export function diagnose(api, num, extra = []) {
  const pr = api("pulls/" + num);
  const sha = pr.head.sha;
  const branch = encodeURIComponent(pr.base.ref);
  const warnings = [],
    blocks = [],
    required = new Set(extra);
  function optional(label, fn, fallback) {
    try {
      return fn();
    } catch (e) {
      warnings.push(label + " unavailable. Check permissions or API limits.");
      return fallback;
    }
  }
  const protections = optional(
    "Branch protection",
    () => api("branches/" + branch + "/protection/required_status_checks"),
    {},
  );
  for (const name of protections.contexts || []) required.add(name);
  const rules = optional(
    "Branch rules",
    () => api("rules/branches/" + branch),
    [],
  );
  for (const rule of rules)
    for (const c of rule.parameters?.required_status_checks || [])
      required.add(c.context);
  const runs = optional(
    "Check runs",
    () => api("commits/" + sha + "/check-runs?per_page=100"),
    { check_runs: [] },
  );
  if (runs.total_count > runs.check_runs.length)
    warnings.push("Only first 100 check runs available");
  const statuses = optional(
    "Commit statuses",
    () => api("commits/" + sha + "/status?per_page=100"),
    { statuses: [] },
  );
  if (statuses.total_count > statuses.statuses.length)
    warnings.push("Commit status history may be incomplete");
  const observed = [
    ...runs.check_runs.map((r) => ({
      name: r.name,
      state: r.conclusion || r.status,
    })),
    ...statuses.statuses.map((r) => ({ name: r.context, state: r.state })),
  ];
  const list = optional(
    "Head workflows",
    () => api("contents/.github/workflows?ref=" + sha),
    [],
  );
  const flows = list
    .filter((f) => /\.ya?ml$/.test(f.name) && f.type === "file")
    .flatMap((f) =>
      optional(
        f.name,
        () => {
          const file = api(
            "contents/.github/workflows/" +
              encodeURIComponent(f.name) +
              "?ref=" +
              sha,
          );
          return [
            workflow(f.name, Buffer.from(file.content, "base64").toString()),
          ];
        },
        [],
      ),
    );
  const change = scenario(api, pr);
  change.action = pr.commits > 1 ? "synchronize" : "opened";
  const prediction = predict(flows, { ...change, required: [...required] });
  const reviews = optional(
    "Reviews",
    () => api("pulls/" + num + "/reviews?per_page=100", true),
    [],
  );
  const latest = new Map();
  for (const r of reviews)
    if (
      r.user &&
      ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state)
    )
      latest.set(r.user.login, r.state);
  const approvals = [...latest.values()].filter((s) => s === "APPROVED").length;
  if (pr.state !== "open")
    blocks.push(pr.merged ? "PR already merged" : "PR closed");
  if (pr.draft) blocks.push("Draft pull request");
  if (pr.mergeable === false || pr.mergeable_state === "dirty")
    blocks.push("Git merge conflict");
  if (["blocked", "behind"].includes(pr.mergeable_state))
    blocks.push(
      "GitHub reports " +
        pr.mergeable_state +
        " — check reviews and base branch requirements",
    );
  if (!pr.mergeable_state || pr.mergeable_state === "unknown")
    warnings.push("GitHub is computing mergeability");
  for (const c of prediction.required) {
    const matches = observed.filter((o) => o.name === c.name);
    c.observed = matches.map((o) => o.state);
    if (!matches.length)
      warnings.push(c.name + " missing on head SHA. " + c.reason);
    else if (
      matches.some((o) => !["success", "neutral", "skipped"].includes(o.state))
    )
      blocks.push(c.name + " · " + c.observed.join(", "));
  }
  return {
    pr: num,
    sha,
    mergeState: pr.mergeable_state,
    approvals,
    blocks,
    warnings,
    observed,
    ...prediction,
  };
}
