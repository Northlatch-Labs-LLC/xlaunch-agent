import { emitTelemetry } from './emit.js'

export function selftest() {
  emitTelemetry('selftest', { ok: true })
  return 'ok'
}
