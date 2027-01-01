import * as v from "vscode";
import { readFileSync } from "node:fs";
import { page } from "../src/page.js";
import { predict } from "../src/engine.js";
import { snapshot } from "./workspace.js";
export function activate(context) {
  const { workspace, window } = v;
  const subs = context.subscriptions;
  const change = new v.EventEmitter();
  const status = window.createStatusBarItem(v.StatusBarAlignment.Left, 30);
  status.command = "checkflow.open";
  let folder = workspace.workspaceFolders?.[0],
    items = [],
    panel,
    timer,
    seq = 0,
    data;
  const tree = window.createTreeView("checkflow.results", {
    treeDataProvider: {
      onDidChangeTreeData: change.event,
      getTreeItem: (x) => x,
      getChildren: () => items,
    },
  });
  function update(message, list = []) {
    items = list;
    tree.message = message;
    change.fire();
  }
  async function refresh() {
    const id = ++seq;
    if (!folder) {
      status.hide();
      data = null;
      update("Open a trusted Git repository.");
      return;
    }
    const cfg = workspace.getConfiguration("checkflow", folder.uri);
    try {
      const info = await snapshot(folder.uri.fsPath, {
        base: cfg.get("base"),
        branch: cfg.get("target"),
        required: cfg.get("required"),
      });
      const result = predict(info.current, info);
      if (id !== seq) return;
      data = info;
      const risk = result.required.filter((r) => r.state === "AT_RISK").length;
      const runs = result.workflows.filter((w) => w.state === "RUN").length;
      status.text =
        `$(git-branch) CheckFlow: ${runs}/${result.workflows.length} run` +
        (risk ? " · " + risk + " at risk" : "");
      status.tooltip = "Open dashboard · " + folder.name + " → " + info.branch;
      status.show();
      const list = [...result.required, ...result.workflows].map((w) => {
        const item = new v.TreeItem(w.name);
        item.description = w.state;
        item.tooltip = w.reason;
        item.iconPath = new v.ThemeIcon(
          {
            RUN: "pass",
            AT_RISK: "warning",
            SKIP: "circle-slash",
            TRIGGERED: "check",
          }[w.state] || "question",
        );
        item.command = w.file
          ? {
              command: "vscode.open",
              title: "Open workflow",
              arguments: [
                v.Uri.joinPath(folder.uri, ".github", "workflows", w.file),
              ],
            }
          : { command: "checkflow.open", title: "Open dashboard" };
        return item;
      });
      update(
        `${folder.name} → ${info.branch} · ${info.files.length} changed files · base ${info.base}`,
        list,
      );
      panel?.webview.postMessage({ type: "snapshot", data });
      return info;
    } catch (e) {
      if (id !== seq) return;
      data = null;
      status.hide();
      panel?.dispose();
      update("Unable to read workflows. " + e.message);
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 450);
  }
  async function open() {
    if (!data) await refresh();
    if (!data) {
      window.showWarningMessage(tree.message || "No workflow data.");
      return;
    }
    if (panel) {
      panel.reveal();
      return;
    }
    panel = window.createWebviewPanel(
      "checkflow.dashboard",
      "CheckFlow · " + data.name,
      v.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [],
      },
    );
    panel.onDidDispose(() => {
      panel = undefined;
    });
    let ready;
    const loaded = new Promise((resolve) => {
      ready = resolve;
    });
    panel.webview.onDidReceiveMessage(async (msg) => {
      if (msg?.type === "ready") {
        ready();
        return;
      }
      if (msg?.type !== "export" || !msg.report) return;
      const uri = await window.showSaveDialog({
        filters: { JSON: ["json"] },
        saveLabel: "Export CheckFlow report",
      });
      if (uri)
        await workspace.fs.writeFile(
          uri,
          Buffer.from(JSON.stringify(msg.report, null, 2)),
        );
    });
    panel.webview.html = page(
      readFileSync(context.asAbsolutePath("out/template.html"), "utf8"),
      data,
    );
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Dashboard initialization timed out")),
        15000,
      );
      loaded.then(() => {
        clearTimeout(timeout);
        resolve();
      });
    });
    return panel?.title;
  }
  const watcher = workspace.createFileSystemWatcher("**/*");
  const changed = (uri) => {
    if (
      folder &&
      workspace.getWorkspaceFolder(uri)?.uri.toString() ===
        folder.uri.toString() &&
      !/[\\/](node_modules|\.git)[\\/]/.test(uri.fsPath)
    )
      schedule();
  };
  subs.push(
    tree,
    status,
    change,
    watcher,
    watcher.onDidChange(changed),
    watcher.onDidCreate(changed),
    watcher.onDidDelete(changed),
    workspace.onDidSaveTextDocument((doc) => changed(doc.uri)),
    workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("checkflow")) schedule();
    }),
    workspace.onDidChangeWorkspaceFolders(() => {
      folder = workspace.workspaceFolders?.[0];
      panel?.dispose();
      refresh();
    }),
    v.commands.registerCommand("checkflow.refresh", refresh),
    v.commands.registerCommand("checkflow.open", open),
    v.commands.registerCommand("checkflow.folder", async () => {
      const next = await window.showWorkspaceFolderPick();
      if (next) {
        folder = next;
        panel?.dispose();
        await refresh();
      }
    }),
    {
      dispose() {
        clearTimeout(timer);
        seq++;
        panel?.dispose();
      },
    },
  );
  return refresh().then(() => undefined);
}
