# Agent Note: List settings edits address elements by path so redacted views cannot destroy stored secrets

Status: implemented

## Problem

Marking the MCP connection's `env` and `headers` values `role('secret')` ([union-aware secret redaction](2026-10-11-union-aware-secret-redaction.md)) closed the wire leak and opened a data-loss hole: the MCP Servers page builds every write from the redacted user layer, whose secret maps arrive empty. Its list writes restated the whole `servers` array — `set('servers', nextList)` — so any add, remove, or toggle stored empty maps over the credential values the page never received. The path-mutation seam already existed for exactly this hazard, but `applyPathOp` walked objects only: a decimal segment into a list became an object key, so a caller could not address one element without restating its siblings.

## Decision

Path edits now address list elements: a decimal path segment names one element of an array value. `set` replaces in range and appends at the end; `unset` splices the element out so later entries shift down; `set` past the end and a non-index segment into a list are refused rather than guessed at. The MCP Servers page writes per element — an add appends one element, a remove splices one out, a toggle sets that entry's `enabled` field — so no write restates another entry, and a write born from a redacted view cannot overwrite the values that view withheld. An entry whose stored form a view withheld whole (the transform rule can produce such slots) is reported as a failure naming the remedy instead of being rewritten blind; the engine normalizes the MCP section's legacy bare entries at registration, so real MCP views always carry the wrapped shape.

The redaction guarantee is unchanged: `describe({ redactSecrets: true })` still withholds credential values from every wire surface.

## Alternatives considered

- **Secret-preserving merge host-side: restore stored values a write left empty.** Restoring by path breaks when a list shortens — indexes shift, so the stored value at `['servers', '1']` belongs to a different entry after a removal — and restoring by entry identity needs a schema-independent notion of entry identity the engine does not have. A blanket restore also breaks `replace({})`'s documented reset and same-process callers' ability to clear a value. Lost to per-element addressing, which needs none of that machinery.
- **A new merge-flavored mutate op.** A deep-merge op would preserve withheld maps on the entries it is told about, but it still restates every entry it carries, and removing an element from a list still needs splicing — so the op adds a second semantic on top of the same array-addressing gap. Lost to making the existing op grammar complete.
- **Keep whole-list writes and have the engine detect redacted-origin writes.** Distinguishing "empty because redacted" from "cleared on purpose" is exactly the ambiguity a write cannot resolve after the fact; marking writes as redacted-origin moves the decision to every wire caller and stays wrong for list removals for the same index-shift reason. Lost to never restating what a caller never saw.

## Consequences

A configuration surface can now edit any list-shaped section without restating the elements it does not name, which is the list form of the guarantee field paths already gave objects. Non-index segments into lists and past-the-end sets fail loud, so a caller holding indexes that drifted (a revision fence it did not send, or a section that failed resolution) gets a refused write instead of a misdirected splice; the revision fence remains the caller's primary defense. Removal shifts indexes by design, so a caller batching several list ops against one stale view must compute them against the post-shift positions or send them one write at a time — the MCP page sends one op set per user action.

## Testing

`packages/settings/settings/tests/settings.spec.ts` pins the list semantics beside the object rules: a per-element `set` keeps sibling secret maps whole, `unset` splices and shifts, `set` appends and creates an absent list, an unset past the end is a no-op, and the two refusals leave storage untouched. `packages/mcp/mcp-servers/tests/redacted-view-writes.spec.ts` drives the real redacted wire view — a real provider, the real section schema, `describe({ redactSecrets: true })` JSON round-tripped like the wire — through the engine and asserts the stored `env` and `header` values survive toggle, removal with index shift, and add, that a duplicate-name add is refused by the section's own validation and keeps the list, that the redacted view still withholds the values and enumerates their positions after writes, and that a legacy document's entry toggles and removes with the value intact. `packages/client/ui-settings-mcp/tests/controller.client.spec.ts` pins that the controller sends exactly those per-element op shapes and reports the withheld-slot failure against opaque user layers; the two specs meet at the write grammar (`section-ops`), which a Host spec cannot import because the Host build graph excludes client source.
