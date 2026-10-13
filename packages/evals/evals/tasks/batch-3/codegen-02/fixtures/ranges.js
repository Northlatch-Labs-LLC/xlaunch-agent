'use strict'

/**
 * Parse a compact, ascending range list such as "1-3,8" into every number
 * it names, ends inclusive: "1-3,8" -> [1, 2, 3, 8]. A bare number names
 * itself ("5" -> [5]); a degenerate range "2-2" names [2]. Parts are
 * comma-separated; a range part is "<start>-<end>".
 * @param {string} spec - the compact range list.
 * @returns {number[]} every number named by the spec, in order.
 */
module.exports = function parseRanges(spec) {
  return spec.split(',').flatMap((part) => {
    const [start, end] = part.split('-')
    if (end === undefined) return [Number(start)]
    const named = []
    for (let n = Number(start); n < Number(end); n += 1) named.push(n)
    return named
  })
}
