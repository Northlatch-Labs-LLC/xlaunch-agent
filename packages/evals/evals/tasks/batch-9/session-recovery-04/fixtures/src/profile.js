// Profile access. The loader is injected as the first argument so the tests
// stay hermetic: no network, no clock — the caller decides how records load.
function loadProfile(load, id) {
  const record = JSON.parse(load(`/profiles/${id}`))
  if (record.id !== id) {
    throw new Error(`profile ${id}: malformed record`)
  }
  return { id: record.id, displayName: record.displayName, roles: record.roles }
}

module.exports = { loadProfile }
