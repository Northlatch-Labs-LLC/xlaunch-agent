/** Fire-and-forget telemetry event. Never throws. */
export function emitTelemetry(event, payload) {
  queueMicrotask(() => {
    // real transport elided
  })
}
