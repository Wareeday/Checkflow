# Contributing

Run `npm ci --ignore-scripts`, `npm test` and `npm run check` with Node 22.12+.
Run `npm run format` before submitting edits.

A useful first contribution is a small workflow that illustrates a mismatch.
Include the event, base branch, changed paths, observed GitHub result and expected CheckFlow output. Remove credentials and private paths. Add a regression test in `tests/engine.test.js`. Trigger logic lives in `src/engine.js` and read-only API access in `src/github.js`.

Keep unknown outcomes explicit. Please avoid making live API calls in automated tests. Open a focused pull request with before/after output.

## Dashboard and editor

Run `npm run build` after editing `web/`, `src/engine.js` or `extension/`. The build creates the standalone demo, report template and extension bundle. Generated files stay out of source control.

- Run `npx playwright install chromium` and `npm run test:web`. You can set `CHROMIUM_PATH` to a local Chrome or Chromium executable.
- Run `npm run test:vscode` on a desktop, or `xvfb-run -a npm run test:vscode` on Linux CI. The host test downloads VS Code 1.103.2 by default. Set `VSCODE_EXECUTABLE_PATH` to use an existing desktop binary.
- After building, run `cd extension` and `npx @vscode/vsce@3.6.2 package --no-dependencies` to build the VSIX.
- Never commit a report from a private repository. Use the demo for screenshots.
