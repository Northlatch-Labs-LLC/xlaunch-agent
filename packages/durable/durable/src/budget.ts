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

export interface SpendResult {
  readonly ok: boolean
  readonly spent: number
  readonly remaining: number
}

export class BudgetLedger {
  private total = 0
  private count = 0

  private constructor(private readonly ceiling: number, private readonly journal: Journal) {}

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

  spent(): number {
    return this.total
  }

  remaining(): number {
    return this.ceiling - this.total
  }

  entries(): number {
    return this.count
  }

  close(): void {
    this.journal.close()
  }
}
