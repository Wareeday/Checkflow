const v = require("vscode");
const assert = require("node:assert/strict");
exports.run = async function () {
  const extension = v.extensions.getExtension("wareeday.checkflow");
  assert.ok(extension, "Missing extension");
  await extension.activate();
  const info = await v.commands.executeCommand("checkflow.refresh");
  assert.ok(info.current.some((w) => w.file === "tests.yml"));
  assert.ok(info.before.some((w) => w.file === "tests.yml"));
  const title = await v.commands.executeCommand("checkflow.open");
  assert.match(title, /CheckFlow/);
  assert.ok(
    v.window.tabGroups.all
      .flatMap((group) => group.tabs)
      .some((t) => t.label === title),
  );
  console.log(
    "PASS: VS Code extension activated, refreshed Git workflows and opened dashboard tab.",
  );
};
