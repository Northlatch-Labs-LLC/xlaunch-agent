---
description: "Hero starting points and sidebar navigation for the blank Web home: one card per capability, each opening a Session with the request ready to edit."
kind: "package-reference"
---

# @xlaunch/client-ui-start

## Summary

`xlaunch-client-ui-start` owns the browser half of the Web home screen. On the blank Hero it renders one starting-point card per capability — each opens a Session with the request ready to edit — and below it the sidebar's navigation and capability sections: skills, MCP servers, hooks, memory, subagent providers, usage, and the session inspector. Capability state arrives through Remotes (`RemoteReadingStore`, `SettingFieldStore`), so the panels project Host-owned settings without this package owning any of them.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The package mounts in the browser client composition; its Host-side node entry is an empty `apply` that keeps the browser-only feature addressable from the host-owned Loader overlay. No configuration is read. A composition that wants starting points and the populated sidebar mounts this row beside the conversation, sidebar, and settings packages it lists as `client.inject` peers.

-----

<a id="model-experience"></a>
## Model Experience

### Hero starting points

#### What the model sees

The plugin registers no prompt, tool, or event. A starting point the operator clicks composes an ordinary user message in the session it opens; from there the conversation's own plugins own everything model-visible, and this package's cards and `SidebarSections` rows never enter a request.

#### Token effect

None. Opening a session from a card produces the card's pre-filled user text as that session's first message; the plugin itself adds no tokens to any request.

#### KV Cache effect

The plugin does not mutate request prefixes. A session opened from a starting point starts its own prefix; nothing this package renders can invalidate another session's provider cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this package is a poor fit. They are current package constraints, not a task backlog.

- **Browser-only surface** — the Host node entry is an empty `apply`; there is no headless behavior to consume, and no capability of the harness changes without the Web client mounted.
- **Projector, not owner** — every capability panel reads its state through the owning controller's Remote; settings written here persist only through those Remotes.

<a id="dev-note"></a>
### Dev Note

**Runtime invariant:** No companion is published. Browser-only projection owns no durable package-local relationship; Remote reading is exercised by the client composition's behavior specs.
