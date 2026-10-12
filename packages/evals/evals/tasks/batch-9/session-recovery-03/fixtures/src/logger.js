// Structured log lines with a usage counter. CommonJS on purpose: the eval
// checks load it with plain `node -e require(...)`.
const stats = require('./stats')

function log(message) {
  return `[log] ${message}`
}

function usageLine() {
  return `[log] events=${stats.count}`
}

module.exports = { log, usageLine }
