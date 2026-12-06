/**
 * Wire types for the Arena Remote namespace.
 *
 * @module @xlaunch/api-arena-controller/types
 */

import type { ArenaCompetitorStats, ArenaMatch } from '@xlaunch/arena'

/** Snapshot of the current match for the watching surface. */
export interface ArenaStateValue {
  /** The pure model snapshot (roster, phase, rounds, eliminations, winner), or `null` when no match exists. */
  readonly match: ArenaMatch | null
  /** Competitor ids whose current round run has not settled yet. */
  readonly pending: readonly string[]
  /** Whether a match exists at all (false before the first start and after reset). */
  readonly active: boolean
  /**
   * Why the last match ended without a judge, when it did: every child failed
   * to spawn, or the fold refused (e.g. the last live competitor was
   * eliminated mid-round). Absent on ordinary operation.
   */
  readonly failure?: string
}

/** Request to start a match. */
export interface ArenaStartRequest {
  /**
   * The brief every competitor works from. Bounded (32,000 characters) —
   * a longer brief refuses with `arena/brief-too-long` instead of fanning an
   * oversized prompt out to every child.
   */
  readonly brief: string
  /**
   * The Agent id whose session parents the children (the watching operator's
   * agent). v1 trusts the caller's choice because the GUI is single-operator;
   * a multi-client deployment gates this on initiator authority before use.
   */
  readonly parentAgentId: string
  /** Optional subset of the fixed roster to compete; omit for all five. */
  readonly personas?: readonly string[]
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

/** Request to stop the running match (empty payload). */
export interface ArenaStopRequest {}

/** The closed-match payload returned by judging. */
export interface ArenaRecordValue {
  /** The durable markdown record (winner plan + rejected angles with reasons). */
  readonly record: string
  /** The final model snapshot. */
  readonly match: ArenaMatch
  /** Per-competitor stats over the completed rounds (chars — no token usage seam exists). */
  readonly stats: readonly ArenaCompetitorStats[]
}
