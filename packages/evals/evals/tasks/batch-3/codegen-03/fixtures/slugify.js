'use strict'

/**
 * Convert a free-text title into a URL slug: Unicode diacritics are folded
 * to their ASCII base letter (Über -> uber), the text is lowercased, every
 * run of non-alphanumeric characters becomes a single hyphen, and leading
 * and trailing hyphens are stripped. Digits are kept.
 * @param {string} title - the free-text title.
 * @returns {string} the slug; punctuation-only input yields ''.
 */
module.exports = function slugify(title) {
  return String(title)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
