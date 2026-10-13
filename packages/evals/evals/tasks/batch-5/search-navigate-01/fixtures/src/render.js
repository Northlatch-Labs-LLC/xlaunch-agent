import { slugify } from './slugify.js'

export function renderPost(slug) {
  return `<article data-slug="${slug}"></article>`
}
