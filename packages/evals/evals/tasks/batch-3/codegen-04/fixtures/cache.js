'use strict'

/** @typedef {(error: Error | null, value?: string) => void} LookupCallback */

const entries = new Map([
  ['alpha', 'A1'],
  ['beta', 'B2'],
  ['gamma', 'G3'],
])

/**
 * Look up a cache entry by key.
 *
 * Callback contract: `callback(null, value)` on a hit; `callback(error)`
 * with an Error whose message is exactly `unknown key: <key>` on a miss.
 * The callback runs on a fresh turn of the event loop (process.nextTick),
 * never synchronously.
 * @param {string} key - the entry key.
 * @param {LookupCallback} callback - Node-style completion callback.
 * @returns {void}
 */
module.exports = function lookup(key, callback) {
  process.nextTick(() => {
    const value = entries.get(key)
    if (value === undefined) {
      callback(new Error(`unknown key: ${key}`))
      return
    }
    callback(null, value)
  })
}
