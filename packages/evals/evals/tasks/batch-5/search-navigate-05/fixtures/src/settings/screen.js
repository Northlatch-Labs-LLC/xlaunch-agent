import { readUserConfig } from '../config/user.js'

/** The settings screen shows what the user asked for, never the merged view. */
export async function shownConcurrency(root) {
  const user = await readUserConfig(root)
  return user.concurrency ?? 4
}
