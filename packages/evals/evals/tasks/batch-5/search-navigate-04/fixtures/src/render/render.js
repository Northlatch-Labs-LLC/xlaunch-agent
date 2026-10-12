import { emitTelemetry } from '../telemetry/emit.js'
import { COMPRESSION } from '../flags.js'

export function render(page) {
  if (COMPRESSION) {
    emitTelemetry('render.compressed', { page })
  }
  return compress(page)
}
