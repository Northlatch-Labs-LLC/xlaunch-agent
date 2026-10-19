/**
 * Checkpoint-per-step on the crash-safe journal: `runOnce(stepKey, execute)`
 * executes a step at most once per recorded outcome and replays the
 * recorded outcome for every later call — across restarts. A step that was
 * begun but never completed (a crash mid-step) re-executes on resume; pair
 * the execute body with `ExactlyOnceLog.admit` on the step's effect key and
 * the side effect itself also runs exactly once. That composition — outcome
 * recorded exactly once, side effect executed exactly once, nothing lost to
 * a kill-9 — is the durability guarantee W4 accepts on.
 *
 * Step outcomes must be JSON-serializable; anything else is rejected before
 * the journal mutates.
 * @module @xlaunch/durable/checkpoint
 */
import { Journal } from './journal.js'

type StepRecord = { readonly state: 'begun' } | { readonly state: 'completed'; readonly outcome: unknown }

export interface StepResult<T> {
  readonly value: T
  /** True when the outcome came from the journal and execute was not called. */
  readonly replayed: boolean
}

const MAX_STEP_KEY_LENGTH = 512

export class Checkpointer {
  private constructor(private readonly journal: Journal, private readonly steps: Map<string, StepRecord>) {}

  static open(dir: string): Checkpointer {
    const steps = new Map<string, StepRecord>()
    const journal = Journal.open(dir, (entry) => {
      const kind = entry.e[0]
      if (kind === 'begin' && typeof entry.e[1] === 'string') {
        steps.set(entry.e[1], { state: 'begun' })
      } else if (kind === 'complete' && typeof entry.e[1] === 'string' && entry.e.length >= 3) {
        steps.set(entry.e[1], { state: 'completed', outcome: entry.e[2] })
      }
    })
    return new Checkpointer(journal, steps)
  }

  state(stepKey: string): 'fresh' | 'begun' | 'completed' {
    const record = this.steps.get(stepKey)
    if (record === undefined) {
      return 'fresh'
    }
    return record.state
  }

  /** The recorded outcome for a completed step, or undefined. */
  completedOutcome(stepKey: string): unknown {
    const record = this.steps.get(stepKey)
    return record !== undefined && record.state === 'completed' ? record.outcome : undefined
  }

  /**
   * Runs `execute` exactly once per recorded outcome: a completed step
   * replays its journal outcome without calling execute; a fresh or
   * interrupted step executes now and records the outcome durably before
   * returning. If `execute` throws, the step stays begun and the next call
   * re-executes it. Guard the body's side effects with `ExactlyOnceLog`
   * admission keyed on the step to make the side effect itself exactly-once.
   */
  runOnce<T>(stepKey: string, execute: () => T): StepResult<T> {
    if (typeof stepKey !== 'string' || stepKey.length === 0 || stepKey.length > MAX_STEP_KEY_LENGTH) {
      throw new TypeError(`step keys must be non-empty strings of at most ${MAX_STEP_KEY_LENGTH} characters`)
    }
    const record = this.steps.get(stepKey)
    if (record !== undefined && record.state === 'completed') {
      return { value: record.outcome as T, replayed: true }
    }
    if (record === undefined) {
      this.journal.append(['begin', stepKey])
      this.steps.set(stepKey, { state: 'begun' })
    }
    const value = execute()
    const serialized = JSON.stringify(value) as string | undefined
    if (serialized === undefined) {
      throw new TypeError('step outcomes must be JSON-serializable (got an undefined, function, or symbol result); nothing was recorded')
    }
    const stored: unknown = JSON.parse(serialized)
    this.journal.append(['complete', stepKey, stored])
    this.steps.set(stepKey, { state: 'completed', outcome: stored })
    return { value, replayed: false }
  }

  close(): void {
    this.journal.close()
  }
}
