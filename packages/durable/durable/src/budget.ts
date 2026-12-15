/**
 * Hard-ceiling budget ledger over the same crash-safe journal. Every
 * accepted spend is durable before `spend` returns; a spend that would
 * push the cumulative total past the ceiling is rejected without mutating
 * anything, and once the ceiling is reached every further spend is
 * rejected — the ceiling is hard, not advisory. State survives restarts
 * by replaying the journal, so a killed workflow resumes with its budget
 * intact, never re-granted.
 * @module @xlaunch/durable/budget
 */
import { Journal } from './journal.js'

/** Result of attempting to charge an amount against a {@link BudgetLedger}. */
export interface SpendResult {
  /** Whether the charge was within the ceiling and recorded. */
  readonly ok: boolean
  /** Cumulative spend after the attempt. */
  readonly spent: number
  /** Remaining headroom under the ceiling. */
  readonly remaining: number
}

/** Hard-ceiling durable spend ledger backed by an append-only {@link Journal}. */
export class BudgetLedger {
  private total = 0
  private count = 0

  private constructor(private readonly ceiling: number, private readonly journal: Journal) {}

  /**
   * Open (or create) a durable budget ledger in `dir` bounded by `ceiling`.
   * @param dir - directory housing the ledger's journal file.
   * @param ceiling - positive finite hard spend limit.
   * @returns initialized {@link BudgetLedger} replayed from disk.
   */
  static open(dir: string, ceiling: number): BudgetLedger {
    if (!Number.isFinite(ceiling) || ceiling <= 0) {
      throw new TypeError('ceiling must be a positive finite number')
    }
    let total = 0
    let count = 0
    const journal = Journal.open(dir, (entry) => {
      if (entry.e[0] === 'spend' && typeof entry.e[1] === 'number') {
        total += entry.e[1]
        count += 1
      }
    })
    const ledger = new BudgetLedger(ceiling, journal)
    ledger.total = total
    ledger.count = count
    return ledger
  }

  /**
   * Attempt to debit `amount` against the ceiling, refusing without mutation if exceeded.
   * @param amount - positive finite spend increment.
   * @param note - optional annotation persisted alongside the entry.
   * @returns outcome indicating admission and updated totals.
   */
  spend(amount: number, note?: string): SpendResult {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new TypeError('spend amounts must be positive finite numbers')
    }
    if (this.total + amount > this.ceiling) {
      return { ok: false, spent: this.total, remaining: Math.max(0, this.ceiling - this.total) }
    }
    this.journal.append(note === undefined ? ['spend', amount] : ['spend', amount, note])
    this.total += amount
    this.count += 1
    return { ok: true, spent: this.total, remaining: this.ceiling - this.total }
  }

  /**
   * Read the cumulative spend recorded so far.
   * @returns cumulative spend committed to the ledger.
   */
  spent(): number {
    return this.total
  }

  /**
   * Read the spend budget remaining below the ceiling.
   * @returns remaining spend headroom below the ceiling.
   */
  remaining(): number {
    return this.ceiling - this.total
  }

  /**
   * Read how many spend entries have been committed.
   * @returns total number of committed spend entries.
   */
  entries(): number {
    return this.count
  }

  /** Close the underlying journal file descriptor. */
  close(): void {
    this.journal.close()
  }
}
