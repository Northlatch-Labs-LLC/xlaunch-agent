'use strict'

// Known-bad mutation canary: skips the leading/trailing-hyphen trim, so
// punctuation at the edges survives as edge hyphens. A contract suite worth
// shipping must reject this file.
module.exports = function slugify(title) {
  return String(title)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
}
