/** @deprecated since 2.3 — superseded by PurgeQueue#drain. Kept one release for compat. */
export function legacyDrain(queue) {
  while (queue.size > 0) queue.pending.pop()
}
