import { DEFAULTS } from './defaults.js'
import { readUserConfig } from './user.js'
import { fromEnv } from './env.js'
import { MAX_CONCURRENCY } from './limits.js'

export async function loadConfig(root) {
  const merged = {
    ...DEFAULTS,
    ...(await readUserConfig(root)),
    ...fromEnv(),
  }
  // Keep a chatty uploader from starving the UI thread.
  merged.concurrency = Math.min(merged.concurrency, MAX_CONCURRENCY)
  return Object.freeze(merged)
}
