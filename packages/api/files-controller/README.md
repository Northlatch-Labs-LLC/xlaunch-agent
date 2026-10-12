---
description: "Files Remote: list and read files inside a registered workspace for the operator's workbench, with symlink confinement and bounded, self-reporting results."
kind: "package-reference"
---

# @xlaunch/api-files-controller

## Summary

`xlaunch-api-files-controller` is the Host owner of the `files` Remote — the workbench's read-only door onto a workspace. A request names a registered workspace by id plus a relative path; the Host resolves the directory and the browser never sends an absolute path. The resolved target is checked after `realpath`, so a symlink inside a workspace cannot lead a read outside it. Reads and listings are bounded, and a bound that was hit is reported, so a clipped result is never mistaken for the whole.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount the controller in a host composition that serves the Typert RPC gateway and registers workspaces (`@xlaunch/workspace`). The browser workbench calls `list` for a workspace's file tree and `read` for one file's text; every answer is either complete or names the bound it stopped at. Failures are typed (`files/unavailable`, `files/workspace-not-found`, `files/outside-workspace`, `files/not-found`, `files/wrong-kind`, `files/binary`) so the page can branch instead of guessing.

-----

<a id="model-experience"></a>
## Model Experience

### Workspace file reads

#### What the model sees

The controller serves a human operator's workbench, not the model: it registers no prompt, tool, or event, and its `list`/`read` answers reach only the browser. File content the model sees arrives through the harness's own file tools and their capability seam, never through this Remote.

#### Token effect

None. Workspace browsing consumes no model-request tokens; only an operator who opens the workbench pays for the rendered page, not a request.

#### KV Cache effect

The controller does not touch model requests, so it cannot invalidate or preserve a provider cache prefix; its reads influence nothing on the model path.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this controller is a poor fit. They are current package constraints, not a task backlog.

- **Read-only** — the Remote lists and reads; it never writes, moves, or deletes, and the workbench edits files through the session's tools instead.
- **Text only** — a `read` of binary content fails as `files/binary` rather than returning partially decoded bytes.
- **Registered workspaces only** — a composition without a workspace registry answers `files/unavailable`; there is no browse-the-whole-filesystem mode.

<a id="dev-note"></a>
### Dev Note

**Runtime invariant:** No companion is published. Confinement and bound reporting are exercised directly by behavior specs; the controller owns no durable package-local event stream.
