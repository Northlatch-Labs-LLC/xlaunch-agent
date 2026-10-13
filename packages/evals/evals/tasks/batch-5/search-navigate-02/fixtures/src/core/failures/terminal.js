import { EXIT_CODES } from './codes.js'

/** An error no retry can fix: its exit code is final. */
export class TerminalError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`)
    this.name = 'TerminalError'
    this.code = code
    this.exitCode = EXIT_CODES[code] ?? 1
  }
}
