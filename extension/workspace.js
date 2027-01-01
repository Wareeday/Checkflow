import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { workflow } from "../src/engine.js";
const run = promisify(execFile);
const split = (text) => text.split("\0").filter(Boolean);
export async function snapshot(root, { base, branch, required }) {
  const git = async (...args) =>
    (
      await run("git", args, {
        cwd: root,
        timeout: 12000,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
      })
    ).stdout;
  if ((await git("rev-parse", "--show-prefix")).trim())
    throw Error("Open the Git repository root as a workspace folder.");
  const dir = ".github/workflows";
  const folder = path.join(root, dir);
  if ((await fs.realpath(folder)) !== path.join(await fs.realpath(root), dir))
    throw Error("Workflow folder must be inside this repository.");
  const files = await fs.readdir(folder, { withFileTypes: true });
  const current = await Promise.all(
    files
      .filter((f) => f.isFile() && /\.ya?ml$/.test(f.name))
      .map(async (f) =>
        workflow(f.name, await fs.readFile(path.join(folder, f.name), "utf8")),
      ),
  );
  if (!current.length) throw Error("No workflow files found.");
  let hash;
  for (const ref of base ? [base] : ["origin/" + branch, branch, "HEAD"]) {
    try {
      hash = (
        await git(
          "rev-parse",
          "--verify",
          "--end-of-options",
          ref + "^{commit}",
        )
      ).trim();
      base = ref;
      break;
    } catch {
      /* try the local fallback */
    }
  }
  if (!hash)
    throw Error("Check your comparison ref or make an initial commit.");
  const start = (await git("merge-base", hash, "HEAD")).trim();
  const [tracked, other, tree, head] = await Promise.all([
    git("diff", "--no-renames", "--name-only", "-z", start, "--"),
    git("ls-files", "--others", "--exclude-standard", "-z"),
    git("ls-tree", "--name-only", "-z", hash, "--", dir + "/"),
    git("branch", "--show-current"),
  ]);
  const before = [];
  for (const f of split(tree).filter((s) => /\.ya?ml$/.test(s))) {
    before.push(workflow(path.basename(f), await git("show", hash + ":" + f)));
  }
  return {
    name: path.basename(root),
    head: head.trim() || "HEAD",
    branch,
    base,
    required,
    current,
    before,
    files: [...new Set(split(tracked + other))],
  };
}
