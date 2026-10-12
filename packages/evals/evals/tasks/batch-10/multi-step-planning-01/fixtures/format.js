// Formats a username for display. Kept CommonJS so the plain `node -e`
// checks load it without package.json module-type negotiation.
module.exports = function upperName(name) {
  return name.toUpperCase()
}
