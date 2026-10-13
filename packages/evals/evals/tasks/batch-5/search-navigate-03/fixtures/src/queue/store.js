const stores = new Map()

export function addJob(root) {
  if (!stores.has(root)) stores.set(root, [])
  return stores.get(root)
}

export function clearStore(root) {
  stores.set(root, [])
}
