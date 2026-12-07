// Normalizes a title into a URL-friendly slug:
// lowercases, trims surrounding whitespace, collapses spaces/underscores to "-",
// and trims leading or trailing hyphens.
function slugify(title) {
  return title.toLowerCase().trim()
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

module.exports = slugify
