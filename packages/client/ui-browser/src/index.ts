/**
 * Browser pane plugin, node half. The empty apply keeps the browser-only
 * feature addressable from the host-owned Loader overlay; the pane itself
 * exists only in the browser entry.
 */

/** Host plugin body — the pane exists only in the browser entry. */
export function apply(): void {}
