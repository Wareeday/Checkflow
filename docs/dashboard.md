# Workflow lab

## Run locally

From the source checkout use Node 22.12+ and Git.

```sh
npm ci --ignore-scripts
npm run build
npm link --ignore-scripts
```

Open `dist/index.html` to try the built-in example. The first YAML import replaces the demo baseline. A second import compares new files against that first set. Import all workflow files for each revision, using distinct filenames. Reset restores the original example. Input stays in your browser.

For a real report, run from the target repository root.

```sh
checkflow dashboard --base origin/main --branch main --required "Backend Tests" "format" -o review.html
```

Open the file in a browser. The report includes the current and baseline trigger configuration, job names and changed paths. With the default `--base HEAD`, the initial comparison uses changes since the latest commit. A custom base compares the working copy to that revision's workflows and uses its merge base with HEAD for changed paths. Reports never overwrite existing files.

### Inspect a PR and recent history

```sh
checkflow dashboard --pr 247 --last 10 --base origin/main -o pr-247.html
```

These optional flags read from the repository's GitHub remote using authenticated `gh`. PR checks display the head state at capture time. The Overview models your local files. Replay uses up to 100 recent closed PRs and the required check names you enter. [Prediction limits](reference.md) also apply here.

### Explore

- Edit the event, activity, target, tag, commit message and changed files. Expand each workflow for its decision and ordered job stages. Dependencies are listed on the job nodes.
- File coverage evaluates each path separately. A matching trigger does not guarantee tests ran.
- Save scenario adds a temporary case for comparison in Replay. Inspect reloads its inputs. Browser refresh or Reset clears saved cases.
- Export JSON saves the simulation. On Replay it includes the before/after comparison. On PR checks it saves the captured PR report.

Keep reports and exports private. They can include local paths, branch names, check results and historical PR metadata. The dashboard is a static snapshot. Refresh the source data by creating a new file or use the [VS Code extension](../extension/README.md) for live worktree updates.
