---
description: "The Workbench: the operator's right-hand panel, a toggled column of tools beside the conversation, with the tool directory projected from the slot registry."
kind: "package-reference"
---

# @xlaunch/client-ui-workbench

## Summary

`xlaunch-client-ui-workbench` is the browser half of the operator's right-hand panel: a toggled column of tools beside the conversation. Three registrations make it work — the panel takes the frame's `workbench` seat and declares `workbench.tool`, the list other plugins add tools to; the header button toggles the column through `ctx.layout`; and the tool directory is projected from the slot registry, so a tool mounted or unmounted at runtime appears on the strip without the panel knowing who owns it. The last-open tool preference persists per browser profile.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The package mounts in the browser client composition; its Host-side node entry is an empty `apply` that keeps the browser-only feature addressable from the host-owned Loader overlay. A plugin that wants its panel on the strip declares a `workbench.tool` row through the slot map — no code here changes per tool. The toggle and edge tab respect `ctx.layout`, so other frame surfaces coordinate with the column instead of colliding with it.

-----

<a id="model-experience"></a>
## Model Experience

### Workbench tool column

#### What the model sees

The panel registers no prompt, tool, or event. Tools that appear on the strip are other plugins' browser surfaces declared as `workbench.tool` rows; their Host-side behavior, if any, belongs to those packages. This package's column, toggle, and directory never enter a model request.

#### Token effect

None. Opening, closing, or switching workbench tools consumes no model-request tokens.

#### KV Cache effect

The plugin does not mutate request prefixes, so it cannot invalidate a provider's reusable cache prefix; nothing it renders reaches the model path.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this package is a poor fit. They are current package constraints, not a task backlog.

- **Browser-only surface** — the Host node entry is an empty `apply`; the column exists only when the Web client is mounted.
- **One tool at a time in the column** — the strip's presentation model is a single active tool panel with directory switching, not a freely tiled multi-tool layout.

<a id="dev-note"></a>
### Dev Note

**Runtime invariant:** No companion is published. Browser-only projection owns no durable package-local relationship; slot projection and toggle behavior are exercised by the client composition's behavior specs.
