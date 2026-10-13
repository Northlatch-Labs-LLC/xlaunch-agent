import { PurgeQueue } from './index.js'
import { clearStore } from './store.js'

// Attached outside the class body so index.js stays free of store imports.
PurgeQueue.prototype.drain = function () {
  const dropped = this.pending.length
  clearStore(this.root)
  this.pending = []
  return dropped
}
