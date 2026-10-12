export { TerminalError } from './failures/terminal.js'
export { shapeError } from './shape.js'

/** An error the caller can meaningfully retry. */
export class RecoverableError extends Error {
  constructor(attempt, cause) {
    super(`attempt ${attempt} failed`, { cause })
    this.name = 'RecoverableError'
    this.attempt = attempt
  }
}
