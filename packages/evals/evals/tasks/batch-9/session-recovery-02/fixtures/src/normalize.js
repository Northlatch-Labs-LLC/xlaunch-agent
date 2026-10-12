// Collapses whitespace for indexed search. CommonJS on purpose: the eval
// checks load it with plain `node -e require(...)`.
function normalizeWhitespace(input) {
  return input
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
function normalizeWhitespace(input) {
  return input.replace(/\s+/g, ' ')
}

module.exports = { normalizeWhitespace }
