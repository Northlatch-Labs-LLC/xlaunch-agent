/**
 * Wire types for the Arena Remote namespace.
 *
 * @module @xlaunch/api-arena-controller/types
 */

import type { ArenaMatch } from '@xlaunch/arena'

/** Snapshot of the current match for the watching surface. */
export interface ArenaStateValue {
  /** The pure model snapshot (roster, phase, rounds, eliminations, winner). */
  readonly match: ArenaMatch
  /** Competitor ids whose current round run has not settled yet. */
  readonly pending: readonly string[]
  /** Whether a match exists at all (false before the first start and after reset). */
  readonly active: boolean
}

/** Request to start a match. */
export interface ArenaStartRequest {
  /** The brief every competitor works from. */
  readonly brief: string
  /** The Agent id whose session parents the children (the watching operator's agent). */
  readonly parentAgentId: string
}

/** Request to remove one competitor. */
export interface ArenaEliminateRequest {
  /** The competitor to remove. */
  readonly competitor: string
}

/** Request to judge the winner. */
export interface ArenaJudgeRequest {
  /** The winning competitor id. */
  readonly winner: string
}

/** The closed-match payload returned by judging. */
export interface ArenaRecordValue {
  /** The durable markdown record (winner plan + rejected angles with reasons). */
  readonly record: string
  /** The final model snapshot. */
  readonly match: ArenaMatch
}
