![CheckFlow — See which checks your changes trigger](docs/banner.svg)

[![Tests](https://github.com/Wareeday/Checkflow/actions/workflows/tests.yml/badge.svg)](https://github.com/Wareeday/Checkflow/actions/workflows/tests.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Node](https://img.shields.io/badge/node-22%2B-38745a)](package.json)

**Why is my PR still waiting for a check?** CheckFlow links GitHub's reported state to the workflow filters that could explain a missing job. Replay your proposed YAML against recent PRs before it reaches the default branch.

## Workflow lab and VS Code

[Open dashboard](https://checkflow-wareeday.pages.dev/) · [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=Wareeday.checkflow)

[Download the offline dashboard](https://github.com/Wareeday/Checkflow/releases/download/v0.2.0/checkflow.html) · [Install the VSIX](https://github.com/Wareeday/Checkflow/releases/download/v0.2.0/checkflow-0.2.0.vsix) · [Usage guide](docs/dashboard.md)

Open the dashboard online or download the HTML for offline use. Try adding `api/server.ts` on its own line to see the missing API check trigger. Import your own workflow YAML to compare revisions locally.

In VS Code, choose **Extensions → … → Install from VSIX…** and select the downloaded file. Open a trusted Git repository, then run **CheckFlow: Open Dashboard**. The Explorer panel shows workflow decisions as you save. [Extension settings](extension/README.md)

![Workflow lab showing a required check at risk and a job dependency graph](docs/workflow-lab.png)

## Try a blocked check in 30 seconds

Use Node 22.12+ and Git. No account or runner needed for this example.

```sh
git clone https://github.com/Wareeday/Checkflow.git
cd Checkflow
npm ci --ignore-scripts
cd examples
node ../src/cli.js predict --files api/docs/start.md --required 'Backend Tests'
```

```text
SKIP      api.yml · paths excluded this change (api/**, !api/docs/**)
RUN       gate.yml · event and filters match
AT_RISK  Backend Tests · api.yml · paths excluded this change (api/**, !api/docs/**)
```

The example exits 1 intentionally. Try `api/app.js` instead to see both workflows trigger. GitHub may leave a required check pending when an entire workflow is filtered out. A skipped job inside a triggered workflow behaves differently. [GitHub's guide](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) explains why.

## Install and use

From the cloned project's root, run `npm run build` followed by `npm link --ignore-scripts`. Run CheckFlow from the root of the repository you want to inspect. Online commands use the [GitHub CLI](https://cli.github.com/) and its active account. CheckFlow makes read-only API calls. It never runs workflow steps.

| Command | What you get |
| --- | --- |
| `checkflow dashboard --base origin/main` | Write an interactive report to `checkflow.html` |
| `checkflow predict --base origin/main --branch main` | Local PR prediction from the merge base through working changes and untracked files |
| `checkflow predict --event push --tag v1.2.0` | Tag filter decisions |
| `checkflow why 247 --repo owner/repo` | Live merge state, reviews, head checks, missing requirements and trigger estimates |
| `checkflow capture 247 > case.yml` | A test case using a real PR's paths and current local predictions |
| `checkflow test case.yml` | Review expected outcomes first, then lock them in |
| `checkflow replay --before origin/main --last 20 --required build` | Estimate how today's edits would change triggers for recent closed PRs |
| `checkflow replay --cases case.yml` | Offline replay against HEAD |
| `checkflow coverage` | Which workflows match each tracked file in isolation |
| `checkflow graph` | Mermaid diagram of local job dependencies |
| `checkflow cost --last 5 --rate 0.008` | Approximate runner minutes and cost at a rate you supply |

Use `--json` for automation or `--help` for options. [How to interpret reports](docs/reference.md) · [Example assertions](examples/.checkflow.yml) · [Contributing](CONTRIBUTING.md)

## Check workflow changes in CI

Commit a reviewed `.checkflow.yml` to your repository. In an existing workflow after checkout and Node setup, install a reviewed revision and test your scenarios.

```yaml
- run: npm install --prefix "$RUNNER_TEMP/cf" --ignore-scripts github:Wareeday/Checkflow#v0.1.0
- run: '"$RUNNER_TEMP/cf/node_modules/.bin/checkflow" test'
```

Trigger decisions are estimates. A matching workflow can still fail, skip jobs or require approval. CheckFlow never authorizes a merge. Licensed under [Apache 2.0](LICENSE).
