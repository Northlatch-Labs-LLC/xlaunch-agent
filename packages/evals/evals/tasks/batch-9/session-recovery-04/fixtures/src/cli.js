// CLI rendering for profile rows. Still on the pre-rename API.
const { fetchProfile } = require('./profile')

function renderProfile(load, id) {
  const profile = fetchProfile(load, id)
  return `${profile.displayName} <${profile.roles.join(', ')}>`
}

module.exports = { renderProfile }
