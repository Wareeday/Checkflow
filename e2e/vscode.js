import { runTests } from "@vscode/test-electron";
import { resolve } from "node:path";
await runTests({
  version: "1.103.2",
  vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH,
  extensionDevelopmentPath: resolve("extension"),
  extensionTestsPath: resolve("e2e/host.cjs"),
  launchArgs: [
    resolve("."),
    "--disable-extensions",
    "--disable-gpu",
    "--skip-welcome",
    "--skip-release-notes",
    "--disable-workspace-trust",
  ],
});
