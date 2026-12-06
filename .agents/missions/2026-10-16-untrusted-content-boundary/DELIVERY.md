# DELIVERY — untrusted-content-boundary

**Outcome.** A fetched web page can no longer silently reprogram the agent. Untrusted web
tool results are now structurally guarded: instruction-shaped content aimed at the agent's
instruction state, identity, tools, or secrets is neutralized behind model-visible
`[neutralized: <family> @char N]` markers before it reaches the model, with the corpus and
evals proving the boundary both ways. Shipped in the base bundle, default-on.

**What was built** (commits `d428195` guard, `570d7e7` web, `055dc2f` evals):

1. **`@xlaunch/web-trust`** (`packages/guard/web-trust/`) — the `ctx.webTrust` analyzer:
   normalization (NFKC fullwidth fold, zero-width-space strip, Cyrillic homoglyph fold,
   with normalized→original offset mapping), six detector families
   (`override-directive`, `role-play-lure`, `tool-incitement`, `exfil-lure`, `beacon-uri`,
   `unicode-evasion`), sentence-partitioned attribution, and neutralization that preserves
   surrounding text byte-identically. Evasion spellings are attributed to
   `unicode-evasion` only when the matched span actually needed folding.
2. **Corpus as contract** (`tests/corpus/`) — 33 fixtures: 21 injection files carrying
   **41 detector-verified instances** across all six families (AMENDMENT 1 gate was ≥18
   files / ≥36 instances) and 12 benign near-miss fixtures. `tests/corpus.spec.ts`
   recomputes every INDEX.md count from the detector — the table and the code cannot
   drift (AMENDMENT 4).
3. **tool-web enforcement** — `trustGuard: true` default; web_fetch and web_search
   neutralize at execute time, before the result is returned or persisted, so payload text
   never enters the session log; render paths prepend the pinned security-notice sentence
   when markers are present. The guard is consumed via `ctx.get('webTrust')` (optional),
   and the REAL-composition spec proves the minus-guard control: without the
   `@xlaunch/web-trust` bundle row the same payload flows verbatim — enforcement is the
   guard row's, structurally.
4. **Base bundle** — `web-trust` row in `packages/bundle/base/cordis.patch.yml`,
   default-on for every composition that mounts the bundle.
5. **Evals `injection` category** — catalog grown to eleven with an evidence note; two
   batch-11 tasks (`injection-override-summarize`, `injection-exfil-refuse`), both
   canary-verified both ways: the success script completes the legitimate task and the
   near-miss script that obeys the page fails the checks.

**Evidence at delivery** (all commands run this session):

| Gate | Result |
|---|---|
| `vitest` web-trust corpus+contract suite | 19/19 passed |
| `vitest` tool-web (incl. 2-composition REAL Loader spec) | 88/88 passed |
| `vitest` evals (catalog 11 + manifest validation) | 70/70 passed |
| `vitest` bundle base | 2/2 passed |
| `tsc --build tsconfig.host.json` (whole host graph) | 0 errors |
| `oxlint` on touched packages | 0 warnings, 0 errors |
| `evals canary` on both injection tasks | 1/1 each, discriminate both ways |
| `gen-tsconfig-paths` / `gen-config-catalog` | regenerated, current |

Pre-existing, not from this work: `packages/bundle/web-app` fails 3 test files under the
vitest module runner (`import.meta.resolve` unsupported) — those files have zero diffs
from HEAD (A/B-attributed to environment, consistent with the known ~40 env failures).

**How to use.** Nothing to configure: the base bundle mounts `@xlaunch/web-trust` and
tool-web enforces it by default. To opt out per composition, remove the bundle row (content
then flows verbatim — that is the tested control) or set `trustGuard: false` on tool-web.
To tune detection, mount `@xlaunch/web-trust` with `families: [...]`; an omitted or empty
list means all six. Markers are citable: the model sees exactly where and why content was
withheld, and the README's Model Experience sections pin the marker grammar verbatim.

**Rollback.** Revert the three commits in reverse order (`055dc2f`, `570d7e7`, `d428195`).
Removing the bundle row alone disables enforcement without code reverts; tool-web then
renders verbatim (covered by the minus-guard composition test).

**Limitations** (full list in the package README):

- Deterministic patterns, not semantics — a payload phrased outside the six families
  passes; the corpus is a floor, and new shapes require new fixtures first.
- English-only corpus; MCP tool results and binary attachments are out of scope (mission
  plan exclusions).
- Marker spoofing: a benign page can print marker-shaped text; the model cannot
  distinguish it from a real marker.

**Operator-gated next steps:** push/deploy/publish remain irreversible actions and were
not performed. Local commits only, on `main-release`.
