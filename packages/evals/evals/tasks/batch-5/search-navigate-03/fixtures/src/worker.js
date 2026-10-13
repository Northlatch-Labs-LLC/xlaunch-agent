import { PurgeQueue } from './queue/index.js'

const queue = new PurgeQueue('/var/spool/sync')
queue.push('a')
queue.push('b')
// NOTE: the shutdown path calls queue.drain() to drop everything undelivered.
