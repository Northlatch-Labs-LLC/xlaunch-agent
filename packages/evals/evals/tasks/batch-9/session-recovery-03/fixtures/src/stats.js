// Usage counters shared with logger.js.
const { log } = require('./logger')

const count = 41

function banner() {
  return `${log('stats loaded')} total=${count}`
}

module.exports = { count, banner }
