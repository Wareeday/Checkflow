# CheckFlow for VS Code

Open a trusted local Git repository containing GitHub Actions workflows. In Explorer, expand **CheckFlow**. Select a workflow to open its YAML. Hover to read a trigger explanation. Use the status bar or **CheckFlow: Open Dashboard** to simulate other events, inspect the job graph and compare with a Git ref.

Configure `checkflow.target`, `checkflow.base` and `checkflow.required` in workspace settings. The sidebar refreshes on saved file changes. Use **CheckFlow: Refresh Predictions** after switching refs. Choose a folder in multi-root workspaces via **CheckFlow: Choose Workspace Folder**.

The default scenario is an opened pull request. Trigger estimates cannot guarantee job execution or merge eligibility. Git must be on PATH. No account, runner or telemetry required.
