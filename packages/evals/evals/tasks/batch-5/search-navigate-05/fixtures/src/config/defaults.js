// Lowest-precedence layer. Every value here can be overridden by the user's
// sync.config.json or by the environment (see load.js for the merge order).
export const DEFAULTS = Object.freeze({
  concurrency: 4,
  retries: 3,
  conflictPolicy: 'ask',
})
