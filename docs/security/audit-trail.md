# Audit Trail

What Xlaunch records about security-relevant actions, where the record lives, and what it can and cannot prove. The [threat model](threat-model.md) names the controls; this page names the evidence they leave.

## The session log is the record

One durable record backs every session: the append-only `SessionEvent` log, persisted as JSONL by the shipped provider. Every security-relevant decision appears in it as an event, typed and cataloged in the [persistence event catalog](../persistence-catalog.md). There is no second, parallel audit sink — a deployment that needs one can implement the `SessionPersistence` service contract out of tree.

## The events that matter

| Event | Records |
|---|---|
| `approval/asked` + `approval/decided` | Every approval question and its outcome; the shared `ApprovalRequestId` pairs the pair, and `toolName`/`callId` tie it to the exact tool call. |
| `approval/policy` | Every change of a session's `ask`/`never` policy, so replay reconstructs what the session would have asked. |
| `sandbox/mode` and `permission/preset` | Mode and preset switches as log-only events, out of the model transcript. |
| `tool/*` lifecycle events | The call itself — tool, arguments, result — from which any post-hoc review starts. |

## Reading it

The log replays: a fresh session rebuilt from its JSONL reproduces the same event sequence, including the approval decisions and policy changes that shaped it. To review what a session did, read the log and filter for the events above; to answer "why did this run not prompt", look for `approval/policy` first, then `approval/decided` outcomes.

## What it cannot prove

- **No tamper evidence.** The log is plaintext JSONL under the harness home, written by the same user that runs the harness; anyone who can edit the file can edit the record. Treat it as a faithful record against accident, not against an adversary with filesystem write access.
- **No export or alerting.** The log is durable and replayable, but Xlaunch ships no viewer, forwarder, or alerting over security events; operate one by reading the JSONL externally.
- **Arguments live in the tool events, not the approval events.** An `approval/asked` names the tool and carries the asker's reason; the invoked arguments sit on the paired tool-call event the `callId` points at.
