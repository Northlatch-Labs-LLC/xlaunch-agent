# @xlaunch/tool-repo-map

## Summary

`xlaunch-tool-repo-map` is the model-facing workspace map: one call renders a deterministic, budget-capped orientation tree of the workspace — directories and notable files, breadth-first with shallow content first. It is the documented middle path between blind reads and deep search: `repo_map` answers "what is this workspace and where do I look" in one call, then `glob`/`grep` take over for anything specific.

## Determinism and budget

The same tree renders the same bytes: breadth-first walk, sorted entries, no timestamps, no random values — the output is prefix-stable and safe anywhere in a conversation. The walk tracks spent bytes as it renders, so the **completed value always respects `maxBytes`** (default 8 KB, minimum 128), and a truncated map says so and names the narrower follow-up (`subdirectory`). Depth caps at `maxDepth` (default 6, max 24).

## Filtering

Noise directories never render: `node_modules`, `.git`, `dist`, `lib`, `build`, `out`, `.xlaunch`, `.cache`, `coverage`, `.next`, `.turbo`, `vendor`, `__pycache__`, `.venv`. Files render only for known source/config extensions (`.ts` … `.css`); unknown extensions and plain text stay out — orientation names structure, not every file.

## Model and token effects

- **Prompt cost when idle:** zero — the tool schema description only (~60 tokens), no section, no injection.
- **Per call:** at most `maxBytes` of output (default 8 KB ≈ 2K tokens), bounded by construction.
- **Cache effect:** none — nothing projects into the durable prefix; output lands as one tool result.

## Setup

```yaml
- id: tool-repo-map
  name: '@xlaunch/tool-repo-map'
```

Requires the `fs` service (mount with any `@xlaunch/fs-*` backend). Configuration: `maxBytes`, `maxDepth`.

## Known Limitations and Deferred Work

- Structure-only: no symbol-level map (tree-sitter signatures) yet — that is the Aider-style enrichment step and lands after a measured need.
- Single-root: workspaces with multiple roots get one map per root call, not a merged multi-root map.
