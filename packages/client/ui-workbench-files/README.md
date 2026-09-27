---
description: "Files tool for the Workbench: the session's workspace as a tree and one file's text, read through the confined files Remote."
kind: "package-reference"
---

# @xlaunch/client-ui-workbench-files

## Summary

`xlaunch-client-ui-workbench-files` contributes one Workbench tool: the session's workspace as a file tree and one file's text beside it. It reads through the `files` Remote, which confines every request to a registered workspace, and it listens to `ctx.workbench` for a file the transcript asked to show, so clicking a file in the conversation opens it here. All copy is locale-owned through the `workbench.files` namespace.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The package mounts in the browser client composition beside `@xlaunch/client-ui-workbench`; its Host-side node entry is an empty `apply` that keeps the browser-only feature addressable from the host-owned Loader overlay. The Host composition must serve the `files` Remote (`@xlaunch/api-files-controller` over a registered workspace) — without it the tree renders the Remote's typed failure instead of content.

-----

<a id="model-experience"></a>
## Model Experience

### Workspace file tree tool

#### What the model sees

The tool registers no prompt, tool, or event. File text it renders is operator-visible page content read through the `files` Remote; the model reads and writes files through the session's own file tools, never through this panel.

#### Token effect

None. Browsing or opening a file in the workbench consumes no model-request tokens.

#### KV Cache effect

The plugin does not mutate request prefixes, so it cannot invalidate a provider's reusable cache prefix; its reads stay on the operator's page.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this package is a poor fit. They are current package constraints, not a task backlog.

- **Read-only viewer** — the tree and text pane show what the `files` Remote returns; editing happens through the session's tools.
- **Registered workspaces only** — the tool browses the session's registered workspace; there is no arbitrary-path mode, matching the Remote's confinement.

<a id="dev-note"></a>
### Dev Note

**Runtime invariant:** No companion is published. Browser-only projection owns no durable package-local relationship; Remote reading and workbench handoff are exercised by the client composition's behavior specs.
