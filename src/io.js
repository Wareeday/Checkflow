import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { workflow } from "./engine.js";
export function exec(command, ...args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60000,
  });
}
export const git = (...args) => exec("git", ...args);
export function revision(ref) {
  return git(
    "rev-parse",
    "--verify",
    "--end-of-options",
    ref + "^{commit}",
  ).trim();
}
export function flows(ref) {
  const dir = ".github/workflows";
  const hash = ref && revision(ref);
  const files = hash
    ? git("ls-tree", "--name-only", "-z", hash, "--", dir + "/")
        .split("\0")
        .map((f) => f.slice(dir.length + 1))
    : fs.existsSync(dir)
      ? fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((x) => x.isFile())
          .map((x) => x.name)
      : [];
  return files
    .filter((f) => /^[^/]+\.ya?ml$/.test(f))
    .sort()
    .map((f) =>
      workflow(
        f,
        hash
          ? git("show", hash + ":" + dir + "/" + f)
          : fs.readFileSync(dir + "/" + f, "utf8"),
      ),
    );
}
export function changes(base, event) {
  const hash = revision(base);
  const start =
    event === "push" ? hash : git("merge-base", hash, "HEAD").trim();
  return [
    ...new Set(
      (
        git("diff", "--no-renames", "--name-only", "-z", start, "--") +
        git("ls-files", "--others", "--exclude-standard", "-z")
      )
        .split("\0")
        .filter(Boolean),
    ),
  ];
}
