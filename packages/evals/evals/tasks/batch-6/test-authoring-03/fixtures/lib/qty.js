// Parses a quantity string (integer or decimal, optional unit) into { value, unit }.
// Whitespace around input or between value and unit is tolerated; unit defaults to "pcs".
// Non-string or unparseable input throws a TypeError.
function parseQty(input) {
  if (typeof input !== 'string') throw new TypeError('input must be a string')
  const match = input.trim().match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]*)$/)
  if (match === null) throw new TypeError('cannot parse quantity: ' + input)
  return {
    value: Number(match[1]),
    unit: match[2] === '' ? 'pcs' : match[2],
  }
}

module.exports = parseQty
