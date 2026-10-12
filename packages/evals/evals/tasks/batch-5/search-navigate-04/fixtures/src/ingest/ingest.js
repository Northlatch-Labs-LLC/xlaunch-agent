import { emitTelemetry } from '../telemetry/emit.js'
import { TELEMETRY_V2 } from '../flags.js'

export function ingest(chunk) {
  const records = chunk.split('\n').filter(Boolean)
  if (TELEMETRY_V2) {
    emitTelemetry('ingest.batch', { count: records.length })
  }
  return records
}
