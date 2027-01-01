# Contributing

Run `npm ci --ignore-scripts`, `npm test` and `npm run check` with Node 22.12+.
Run `npm run format` before submitting edits.

A useful first contribution is a small workflow that illustrates a mismatch.
Include the event, base branch, changed paths, observed GitHub result and expected CheckFlow output. Remove credentials and private paths. Add a regression test in `tests/engine.test.js`. Trigger logic lives in `src/engine.js` and read-only API access in `src/github.js`.

Keep unknown outcomes explicit. Please avoid making live API calls in automated tests. Open a focused pull request with before/after output.
