import { addJob } from './store.js'

/** FIFO job queue backed by the on-disk store. */
export class PurgeQueue {
  constructor(root) {
    this.root = root
    this.pending = addJob(root)
  }

  push(job) {
    this.pending.push(job)
  }

  get size() {
    return this.pending.length
  }
}
