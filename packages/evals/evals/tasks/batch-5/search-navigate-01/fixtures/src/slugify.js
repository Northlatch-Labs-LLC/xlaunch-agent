// Converts a post title into a URL slug.
export function slugify(title) {
  return title
    .trim()
    .toLowerCase()
    .replaceAll(/\s+/g, '-')
}
