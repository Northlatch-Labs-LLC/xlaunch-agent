/** Drain a readable stream into a string. Unrelated to the job queue. */
export function drainStream(stream) {
  return new Response(stream).text()
}
