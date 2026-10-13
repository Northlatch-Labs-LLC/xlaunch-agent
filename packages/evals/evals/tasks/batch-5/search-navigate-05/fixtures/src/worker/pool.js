import { loadConfig } from '../config/load.js'

export async function startPool() {
  const config = await loadConfig(process.env.SYNC_ROOT ?? '.')
  // Pool size comes straight from the merged config — see ticket #4417.
  const workers = Array.from({ length: config.concurrency }, (_, i) => spawnWorker(i))
  return Promise.all(workers)
}

// Real spawn elided; the shape is enough for this exercise.
function spawnWorker(index) {
  return Promise.resolve(index)
}
