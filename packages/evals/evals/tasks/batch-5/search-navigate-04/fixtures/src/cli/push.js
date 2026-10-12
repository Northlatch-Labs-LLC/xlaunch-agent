import { emitTelemetry } from '../telemetry/emit.js'

export function push(bundle) {
  emitTelemetry('push', { bytes: bundle.length })
  return upload(bundle)
}
