import { renderPost } from './render.js'
import { slugify } from './slugify.js'

export function main(argv) {
  const slug = slugify(argv[0])
  return renderPost(slug)
}
