---
description: "The feedback package group: user feedback on assistant messages, for users and maintainers choosing, composing, or debugging feedback capture."
kind: "package-group"
---

# feedback/ — recorded human feedback

## Summary

The feedback group collects human opinions about Xlaunch's work: users rate or annotate individual assistant messages. Feedback never reaches the model — it is a signal about the output, never input to it. Product surfaces read and change per-message ratings through the `messageFeedback` service. This page maps the group; the package README and the [feedback subsystem page](../../docs/subsystems/feedback.md) own the contract.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

<a id="packages"></a>
## Packages

| Package | Role |
|---|---|
| [`message-feedback`](message-feedback/README.md) | Per-message ratings and notes, served to product surfaces through the `messageFeedback` service |

Per-message ratings and notes are stored with the session, survive restarts, and never appear in model history or telemetry.

<a id="related-documentation"></a>
## Related documentation

- [Feedback subsystem](../../docs/subsystems/feedback.md) — the message-feedback types, service contract, and Web consumer.
- [Session telemetry subsystem](../../docs/subsystems/session-telemetry.md) — the sharing policy a telemetry backend discloses.

<a id="dev-note"></a>
## Dev Note

None.
