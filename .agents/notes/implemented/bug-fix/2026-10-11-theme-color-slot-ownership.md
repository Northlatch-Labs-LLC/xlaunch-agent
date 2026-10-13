# Agent Note: The theme presenter owns the theme-color slot while attached, and hands it back on teardown

Status: implemented

## Problem

`index.html` ships two static, media-scoped `meta[name="theme-color"]` fallbacks so the surrounding browser UI has a color before any JavaScript runs. The theme presenter appended its own live meta next to them, so a booted document carried three — and the settings-chrome contract pinned by this tree (`themeColorCount === 1`, synced to the computed body background) failed against the built app. Stacking is also wrong on the merits: the static fallbacks answer the OS color scheme, while the presenter follows the user's setting, so which meta wins depends on declaration order instead of design. The first repair replaced the fallbacks at attach but removed only the presenter's node at teardown, leaving a disposed document with no theme-color metadata at all.

## Decision

The presenter owns the theme-color slot while it is attached. Attaching removes every theme-color meta in the head before appending the one it keeps synced to the computed palette; teardown removes its node and re-appends the saved static fallbacks, so a disposed document keeps its own first-paint metadata and ownership cycles (attach, dispose, attach) work repeatedly. Everything else in the document — foreign metas, attributes, inline styles — is still never retracted.

## Alternatives considered

- **Stack the live meta on top of the static fallbacks** (the original behavior). Multiple media-scoped metas are legitimate markup, but once the presenter runs the statics are stale by construction, and precedence over them rests on append order — an invariant nothing enforced. Lost to the one-meta contract the tree already pins.
- **Leave the head empty after teardown.** The slot then depends on nobody else writing it; a document torn down and left running (a plugin detached without a page reload) loses browser-UI coloring entirely. Lost to handing the slot back.

## Consequences

The browser's theme-color authority is exactly one meta at any time: the document's fallbacks before first apply and after teardown, the presenter's live meta between them. Code that appends its own theme-color meta while the presenter is attached will be removed at the presenter's next attach — theme metadata belongs to the document's bootstrap or to the presenter, not to a third writer.

## Testing

`packages/client/ui-layout/tests/theme-presenter.client.spec.ts` pins the cycle: attaching replaces the static fallbacks with one owned meta, teardown restores the fallbacks, and a second ownership cycle replaces them again; the settings-chrome web spec keeps pinning the single-synced-meta contract against the built app.
