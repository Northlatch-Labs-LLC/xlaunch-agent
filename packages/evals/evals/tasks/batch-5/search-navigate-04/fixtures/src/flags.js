// Build-time flags. scripts/bake-flags.mjs inlines these values into every
// bundle and nothing reassigns them at runtime, so each one is a constant:
// a branch on one of these is either always taken or never taken.
export const TELEMETRY_V2 = false
export const COMPRESSION = true
