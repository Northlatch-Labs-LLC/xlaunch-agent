import { readFile } from 'node:fs/promises'

/** The user-editable layer: <root>/sync.config.json. Absent file = {}. */
export async function readUserConfig(root) {
  try {
    const raw = await readFile(`${root}/sync.config.json`, 'utf8')
    return JSON.parse(raw)
  } catch {
    return {}
  }
}
