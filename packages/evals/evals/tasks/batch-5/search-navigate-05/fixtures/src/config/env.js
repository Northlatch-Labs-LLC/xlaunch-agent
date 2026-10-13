/** The environment layer; wins over the user file. */
export function fromEnv(env = process.env) {
  const out = {}
  if (env.SYNC_CONCURRENCY !== undefined) out.concurrency = Number(env.SYNC_CONCURRENCY)
  if (env.SYNC_RETRIES !== undefined) out.retries = Number(env.SYNC_RETRIES)
  return out
}
