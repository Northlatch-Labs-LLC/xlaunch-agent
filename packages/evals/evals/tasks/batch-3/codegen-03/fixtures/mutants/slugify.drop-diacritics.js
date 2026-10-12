'use strict'

// Known-bad mutation canary: drops the diacritic-folding step, so accented
// letters survive as non-ASCII or collapse into hyphens. A contract suite
// worth shipping must reject this file.
module.exports = function slugify(title) {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
