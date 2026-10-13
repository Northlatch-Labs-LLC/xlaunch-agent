/**
 * Exactly-once admission boundary: `admit(key)` returns true the first time
 * a key is ever seen and false for every later duplicate — across process
 * restarts, because the admission is fsynced into the journal before the
 * answer is returned. This is the W4 primitive that makes late messages,
 * duplicate deliveries, and kill-9/resume flows side-effect-free: a tool
 * outcome admitted once can never admit again, and an admission the caller
 * acted on can never be lost.
 *
 * Single-writer per journal directory: the host or workflow worker holds
 * the exclusive claim.
 * @module @xlaunch/durable/exactly-once
 */
import { Journal } from './journal.js'

const MAX_KEY_LENGTH = 512

export class ExactlyOnceLog {
  private constructor(private readonly journal: Journal, private readonly admitted: Set<string>) {}

  static open(dir: string): ExactlyOnceLog {
    const admitted = new Set<string>()
    const journal = Journal.open(dir, (entry) => {
      if (entry.e[0] === 'admit' && typeof entry.e[1] === 'string') {
        admitted.add(entry.e[1])
      }
    })
    return new ExactlyOnceLog(journal, admitted)
  }

  /**
   * Returns true when this call is the first admission of `key` — durable
   * before returning — and false when the key was admitted before, by this
   * process or any process before a crash.
   */
  admit(key: string): boolean {
    if (typeof key !== 'string' || key.length === 0 || key.length > MAX_KEY_LENGTH) {
      throw new TypeError(`admission keys must be non-empty strings of at most ${MAX_KEY_LENGTH} characters`)
    }
    if (this.admitted.has(key)) {
      return false
    }
    this.journal.append(['admit', key])
    this.admitted.add(key)
    return true
  }

  keys(): readonly string[] {
    return [...this.admitted]
  }

  close(): void {
    this.journal.close()
  }
}
