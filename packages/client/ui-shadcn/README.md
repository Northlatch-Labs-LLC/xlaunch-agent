---
description: "shadcn/ui component ports (Button, Badge, Switch, Tabs, Dialog) themed entirely by the Xlaunch token mapping, for surfaces assembled through the static client shell."
kind: "package-library"
---

# @xlaunch/client-ui-shadcn

## Summary

`xlaunch-client-ui-shadcn` is a component stock, not a plugin: Button, Badge, Switch, Tabs, and Dialog ported from the shadcn/ui shapes and themed entirely by the Xlaunch `--xl-*` token mapping, so light paper, dark ink, and the brand green stay the only accents. `apps/web` statically assembles the barrel and compiles `styles.css` through its Tailwind pipeline; feature surfaces import components from `@xlaunch/client-ui-shadcn` the way they import `@xlaunch/client-ui-primitives`, and no component references a color the platform does not own.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Import components from the package root. The theme ships with the package: the stylesheet is exported at `./styles.css`, and its `@source` directive points at the shipped component sources, so a Tailwind v4 pipeline that compiles the exported sheet picks up exactly the classes these components use:

```tsx
import { Button } from '@xlaunch/client-ui-shadcn'
import '@xlaunch/client-ui-shadcn/styles.css'
```

`apps/web` resolves the same bare specifier through its own alias instead, because `@tailwindcss/vite` skips everything under `node_modules` and the sheet must be a repository file for that pipeline to see it; a deployment whose pipeline does read installed packages imports the export directly. The theme maps every color onto the `--xl-*` tokens the assembling app sets on the document, so the components carry no palette of their own.

`cn` (clsx composition plus tailwind-merge) is re-exported for callers that need to compose conditional component classes; a later utility always wins over an earlier conflicting one.

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/button.tsx`](src/button.tsx) | Button port over `class-variance-authority` variants |
| [`src/badge.tsx`](src/badge.tsx) | Badge port |
| [`src/switch.tsx`](src/switch.tsx) | Switch port over Radix primitives |
| [`src/tabs.tsx`](src/tabs.tsx) | Tabs port over Radix primitives |
| [`src/dialog.tsx`](src/dialog.tsx) | Dialog port over Radix primitives |
| [`src/lib/utils.ts`](src/lib/utils.ts) | `cn`: clsx composition plus tailwind-merge |
| [`src/styles.css`](src/styles.css) | The Tailwind v4 theme: tokens, sources, and utilities for this package's classes; exported at `./styles.css` and shipped with the component sources its `@source` scans |

The runtime libraries the barrel imports — react, the Radix primitives, cva, clsx, and tailwind-merge — are this package's own dependencies, so an install of the published tarball resolves them without help from the assembling surface; the static shell still bundles them from its own install.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Web styling](../../../docs/web-styling.md) — the token authority these components consume.
- [ui-primitives](../ui-primitives/README.md) — the shared primitive catalog and when to promote a control into it.

-----

<a id="model-experience"></a>
## Model Experience

None, as this component stock registers no plugin, service, or model-facing schema.

#### KV Cache effect

Nothing here enters a model request, so provider cache reuse is unaffected.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **The stock is assembled only through the static shell** — no dynamic client row serves these components, so a plugin package cannot import them at runtime; the module-table route is deliberately absent.
- **Theme coverage is per-component** — a shadcn primitive ported without a token mapping renders unstyled; the port list in `src/index.ts` is the whole inventory.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
