/**
 * Numeric limits of the Schedule domain, in a module with no Host dependency
 * so the Client face can export the same values the Host enforces.
 *
 * @module @xlaunch/schedule/limits
 */

/** Shortest interval, in seconds, a repeating schedule may have. */
export const MIN_EVERY_INTERVAL_SECONDS = 300
