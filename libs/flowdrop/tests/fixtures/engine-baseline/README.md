# Engine baseline

What the workflow store does with edits today, recorded so that a plain TypeScript engine can be
compared with it. A case says what happens, not what should happen: some of it is odd, and a few
cases carry a `note` saying the behaviour is known to be changed later.

`tests/unit/engine/baseline.test.ts` runs every case on the real store and compares.

## Files

- `<name>.json`: a case written by hand (`title`, `note`, `given`, `steps`); `expect` is recorded.
- `random-NN.json`: 30 accepted steps drawn from seed `NN` (`tests/unit/engine/baselineRandom.ts`).
  The whole file is recorded.
- `random-start.given.json`: the `given` every random sequence starts from.

## Format

```jsonc
{
  "title": "…",
  "note": "…", // optional
  "given": { "workflow": {}, "nodeTypes": [] },
  "steps": [],
  "expect": {
    "steps": [{ "ok": true }, { "ok": false, "code": "NODE_NOT_FOUND" }],
    "workflow": {}, // after the last step
    "undoSteps": 2, // how often undo works from there
    "undoRestoresStart": true // whether that gives the loaded workflow back
  }
}
```

A step is a command line (`"connect a.1:out to b.1:in"`) or a store call `{ "call", "args" }`:

| `call`               | `args`                             | Does                                                                                              |
| -------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| `updateNodeConfig`   | `[nodeId, config, { "fieldKey" }]` | As the config panel does: `updateNodeConfig(nodeId, { data: { ...node.data, config } }, options)` |
| `finalizeNodeConfig` | `[]`                               | Ends the config edit                                                                              |
| `executeBatch`       | `[[line, …]]`                      | Runs the lines as one batch; `code` is that of the line that failed                               |

The store runs without a canvas: card sizes are computed, and the editor settings are the defaults.

Only what cannot be equal between two runs is normalised: `metadata.createdAt`, `updatedAt`,
`versionId` and `updateNumber` are left out, and random (UUID) edge ids become `edge-1`, `edge-2`, …
in the order they first appear.

## Recording again

```bash
UPDATE_ENGINE_BASELINE=1 pnpm exec vitest run --project=unit tests/unit/engine
```

This rewrites `expect` in the named cases and the random files whole, and always passes. Nothing
records without the variable.

Record again only when the behaviour of the store is **meant** to change, or when a case is added.
Do it in the same commit as the change, and read the diff: every changed line is a change in what
hosts and users get. A test that fails after a refactoring is a finding, not a reason to record.
