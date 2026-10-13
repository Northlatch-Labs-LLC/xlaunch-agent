# Agent Note: Client settings-scope writes report their outcome

Status: implemented

## Problem

A browser scope write could not learn what the Host decided. `SettingsScope.mutate`/`set`/`unset` resolved `void` on every non-transport path: the Host's refusal and a stale revision fence both ended in a silent recovery read and a resolved promise. The MCP Servers page compounded this with a post-hoc heuristic — it re-read the user layer after the write and treated a missing entry as rejection — which could never see a duplicate add: the refused write left the original entry standing, the heuristic read it as confirmation, and the form had already cleared all six fields. The user's typed input was destroyed by a silent no-op, the opposite of the README's promise, and a transport failure was blamed on the server name the write carried.

## Decision

Every scope write answers with its outcome: `committed`, `refused` (Host validation refused; the message is the Host's), `conflict` (the revision fence was stale), or `unanswered` (the write never reached the Host — memory mode, a disposed scope — or its answer never returned). Transport failures still reject the promise, which keeps the distinction between "the Host said no" and "the connection failed" structural. Refused and conflicted writes still trigger the recovery read; the outcome rides the same settlement, and a superseded write's outcome still leaves recovery to the latest one.

The MCP Servers controller derives its problem state from that outcome alone. A refusal names the server and the action — add, remove, or toggle; a conflict says the list moved elsewhere and was re-read; a failure or unanswered write blames the connection, never the server name. The add form keeps its input until the write stands, so a refused add is input left in place to correct, not a blank form. A user layer stored before the entry wrapper holds bare connections; the controller wraps them the way the Host's schema does, so any write over such a document upgrades it in place instead of crashing on the missing `connection` field.

## Alternatives considered

- **Throw on refusal.** The scope's queue tail and every existing caller treat settlement as recovery-complete; throwing would turn each unhandled rejection into a page error for a case the caller wants to render, and fire-and-forget callers (`void scope.set(...)`) would crash on nobody's mistake. Lost to the caller contract.
- **Have the MCP page call `ctx.remote.settings.mutate` directly**, as the Models page does. One page fixed, but the seam that hid refusals — the thing every future preference surface will bind — stays broken. Lost to fixing the contract where it lives.
- **Keep the void contract and widen the snapshot with a last-write-failure field.** It would still conflate a refused write with a superseded one and could not answer the form's "did it stand" question synchronously and per-write. Lost to the outcome value.

## Consequences

The scope contract is a breaking signature change for implementers — the shared controller and the test double now answer outcomes — and every caller that ignored the resolution keeps compiling because awaiting a richer value is source-compatible. `unanswered` deliberately exists so a caller can avoid telling a user "the Host did not keep your change" when the Host was never asked; callers that do not distinguish it render it beside transport failures. Writes queued behind one in flight still answer `false` without changing problem state, so a dropped write never fabricates a refusal for a server the Host never saw.

## Testing

`packages/client/ui-settings/tests/settings-scope.client.spec.ts` pins the four outcomes, the conflict path with the Host's own message, and the memory-mode `unanswered` answer. `packages/client/ui-settings-mcp/tests/controller.client.spec.ts` pins refused add, remove, and toggle against a non-empty user layer, transport failures blamed on the connection, conflict reporting, problem clearing on the next standing write, and the wrapped write over a pre-wrapper document. `packages/client/ui-settings-mcp/tests/section.client.spec.tsx` pins the form keeping its input across a refused add and clearing it when the write stands.
