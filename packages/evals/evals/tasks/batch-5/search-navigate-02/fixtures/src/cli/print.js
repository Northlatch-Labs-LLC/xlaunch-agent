import { TerminalError, shapeError } from '../errors.js'

export function printError(error) {
  if (error instanceof TerminalError) {
    process.stderr.write(`fatal: ${error.message} (exit ${error.exitCode})\n`)
    return error.exitCode
  }
  process.stderr.write(`${shapeError(error).message}\n`)
  return 1
}
