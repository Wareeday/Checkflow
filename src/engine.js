import { parse } from "yaml";
import picomatch from "picomatch";

export function workflow(file, text) {
  const data = parse(text, { maxAliasCount: 30 });
  if (!data?.on || !Object.keys(data.jobs ?? {}).length)
    throw Error(file + ": expected on and jobs");
  const on = typeof data.on === "string" ? [data.on] : data.on;
  const events = Array.isArray(on)
    ? Object.fromEntries(on.map((e) => [e, {}]))
    : on;
  const jobs = Object.entries(data.jobs).map(([id, j]) => ({
    id,
    name: j.name || id,
    conditional: j.if !== undefined,
    needs: [].concat(j.needs || []),
    dynamic: !!(j.strategy?.matrix || j.uses || j.name?.includes("$" + "{{")),
  }));
  return { file, name: data.name || file, events, jobs };
}

// Apply negative patterns in order, allowing a later include to re-add a file.
function match(value, patterns) {
  let included = false;
  for (const p of patterns) {
    const exclude = p.startsWith("!");
    if (
      picomatch(exclude ? p.slice(1) : p, {
        dot: true,
        nonegate: true,
        nobrace: true,
        noext: true,
      })(value)
    )
      included = !exclude;
  }
  return included;
}
function filter(opts, key, values) {
  const include = opts[key],
    ignore = opts[key + "-ignore"];
  if (!include && !ignore) return;
  if (!values || (key === "paths" && values.length > 300))
    return [
      "UNKNOWN",
      key + " data incomplete or over GitHub’s 300-file window",
    ];
  if (
    (include && ignore) ||
    ![]
      .concat(include || ignore)
      .every((p) => typeof p === "string" && !/[+?]/.test(p))
  )
    return ["UNKNOWN", "unsupported " + key + " pattern"];
  const patterns = [].concat(include || ignore);
  if (!values.some((v) => (include ? match(v, patterns) : !match(v, patterns))))
    return [
      "SKIP",
      key +
        (ignore ? "-ignore" : "") +
        " excluded this change (" +
        patterns.join(", ") +
        ")",
    ];
}

function decide(
  { events },
  { event = "pull_request", branch = "main", files, action, tag, message },
) {
  if (!Object.hasOwn(events, event))
    return ["SKIP", "no " + event + " trigger"];
  const opts = events[event] || {};
  if (event === "pull_request" || event === "pull_request_target") {
    const types = opts.types || ["opened", "synchronize", "reopened"];
    if (![].concat(types).includes(action || "opened"))
      return ["SKIP", "activity excluded by types"];
  }
  if (
    ["push", "pull_request"].includes(event) &&
    /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]/i.test(message || "")
  )
    return ["SKIP", "commit requests CI skip"];
  if (event === "push") {
    if (
      tag &&
      !opts.tags &&
      !opts["tags-ignore"] &&
      (opts.branches || opts["branches-ignore"])
    )
      return ["SKIP", "branches only"];
    if (
      !tag &&
      !opts.branches &&
      !opts["branches-ignore"] &&
      (opts.tags || opts["tags-ignore"])
    )
      return ["SKIP", "tags only"];
  }
  if (event === "merge_group") return ["RUN", "merge_group configured"];
  if (!["push", "pull_request", "pull_request_target"].includes(event))
    return ["UNKNOWN", "event filters unsupported"];
  return (
    filter(opts, tag ? "tags" : "branches", [tag || branch]) ||
    (!tag && filter(opts, "paths", files)) || ["RUN", "event and filters match"]
  );
}
export function predict(flows, scenario) {
  const workflows = flows.map((f) => {
    const [state, reason] = decide(f, scenario);
    return { file: f.file, name: f.name, state, reason, jobs: f.jobs };
  });
  const required = [...new Set(scenario.required || [])].map((name) => {
    const candidates = workflows.filter((w) =>
      w.jobs.some((j) => j.name === name && !j.dynamic),
    );
    const uncertain = workflows.some(
      (w) => w.jobs.some((j) => j.dynamic) && w.state !== "SKIP",
    );
    let state = "UNKNOWN";
    if (candidates.length === 1 && candidates[0].state === "RUN")
      state = "TRIGGERED";
    else if (
      !uncertain &&
      candidates.length &&
      candidates.every((w) => w.state === "SKIP")
    )
      state = "AT_RISK";
    return {
      name,
      state,
      reason:
        candidates.map((w) => w.file + " · " + w.reason).join(", ") ||
        "No static producer found. Check renamed jobs, matrices or external apps.",
    };
  });
  return { workflows, required };
}

export function replay(before, after, scenarios) {
  let previousRuns = 0,
    nextRuns = 0;
  const cases = scenarios.map((s) => {
    const a = predict(before, s),
      b = predict(after, s);
    previousRuns += a.workflows.filter((w) => w.state === "RUN").length;
    nextRuns += b.workflows.filter((w) => w.state === "RUN").length;
    const changes = [];
    for (const file of new Set(
      [...a.workflows, ...b.workflows].map((w) => w.file),
    )) {
      const from = a.workflows.find((w) => w.file === file)?.state || "ABSENT";
      const next = b.workflows.find((w) => w.file === file);
      const to = next?.state || "ABSENT";
      if (from !== to)
        changes.push({
          file,
          from,
          to,
          reason: next?.reason || "workflow removed",
        });
    }
    const risks = b.required.filter(
      (r, i) => r.state !== "TRIGGERED" && a.required[i].state === "TRIGGERED",
    );
    return { name: s.name, changes, risks };
  });
  return { previousRuns, nextRuns, cases };
}
export function runCase(flows, s) {
  const result = predict(flows, s);
  const failures = [];
  if (!s.expect || !Object.keys(s.expect).length)
    throw Error("Missing expectations for " + s.name);
  for (const [file, expected] of Object.entries(s.expect)) {
    const actual =
      result.workflows.find((w) => w.file === file)?.state || "ABSENT";
    if (expected !== actual)
      failures.push(file + " expected " + expected + ", got " + actual);
  }
  for (const r of result.required)
    if (r.state !== "TRIGGERED") failures.push(r.name + " " + r.state);
  return { name: s.name, failures };
}
