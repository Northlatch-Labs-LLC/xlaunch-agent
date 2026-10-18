/**
 * Host Arena Remote owner: runs one staged match over the configured subagent
 * provider and exposes watch/control to the workbench tab.
 *
 * The controller is transport and orchestration only: the pure lifecycle lives
 * in `@xlaunch/arena`, children come from the same `ctx.subagents` registry
 * the delegation tool uses, and the judged record is returned to the caller to
 * persist (workspace memory or a session artifact) — this package never
 * writes storage itself.
 *
 * @module @xlaunch/api-arena-controller
 */

import { Context } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'
import { SessionId } from '@xlaunch/session'
import {
  advance, eliminate, judge, matchRecord, startMatch,
  type ArenaMatch, type ArenaRoundResult, type ArenaSubmission,
} from '@xlaunch/arena'
import type { SubagentResult } from '@xlaunch/subagent'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type {
  ArenaEliminateRequest, ArenaJudgeRequest, ArenaRecordValue, ArenaStartRequest, ArenaStateValue,
} from './types.ts'

export type * from './types.ts'

declare module '@xlaunch/typert-protocol' {
  /** Arena failures the workbench can branch on. */
  interface RemoteErrorDetailsMap {
    /** A match is already running; one at a time in v1. */
    'arena/busy': Record<string, never>
    /** No match exists to control. */
    'arena/no-match': Record<string, never>
    /** The match is not in a state that accepts this call. */
    'arena/wrong-phase': Record<string, never>
    /** The named competitor is unknown or already gone. */
    'arena/unknown-competitor': Record<string, never>
    /** Children failed to start. */
    'arena/spawn-failed': Record<string, never>
  }
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the Arena `arena` Remote namespace. */
    arenaController: ArenaController
  }
}

/** The persona instruction each roster member runs with. */
const PERSONA_INSTRUCTIONS: Readonly<Record<string, string>> = {
  contrarian: 'You are the Contrarian competitor. Argue why the brief\'s obvious approach is wrong and what everyone is missing. Attack assumptions, not people.',
  minimalist: 'You are the Minimalist competitor. Pitch the smallest thing that delivers the brief\'s core value. Cut everything that is not load-bearing.',
  maximalist: 'You are the Maximalist competitor. Pitch the ambitious version: what would this be if it had to be best-in-class? Name the moons and what they buy.',
  'risk-first': 'You are the Risk-first competitor. Lead with what can go wrong, the failure modes, and the plan that survives them. Security, rollback, blast radius.',
  budget: 'You are the Budget competitor. Lead with cost: tokens, wall-clock, operator attention. Pitch the plan that reaches the goal cheapest per unit of value.',
}

/** Round prompts for each phase. */
function roundPrompt(phase: 'angles' | 'critique' | 'final', brief: string, rivals: string): string {
  if (phase === 'angles') {
    return `Arena brief:\n\n${brief}\n\nPitch your angle in at most 300 words. You are competing against rival advisors; be concrete and committed — no hedging into consensus.`
  }
  if (phase === 'critique') {
    return `Arena brief:\n\n${brief}\n\nYour rivals' angles:\n\n${rivals}\n\nCross-critique in at most 250 words: name the two strongest rival angles, the weakest claim among them, and what your angle survives or yields.`
  }
  return `Arena brief:\n\n${brief}\n\nThe cross-critique record:\n\n${rivals}\n\nYou are the finalist. Write the exact development plan in markdown: outcome, steps with owners and gates, risks with rollbacks, budget. At most 600 words. This plan competes for the operator's single pick.`
}

/** Flatten one run's output to plain text for the model. */
function outputText(result: SubagentResult): string {
  return result.output
    .map(block => block.type === 'text' ? block.text : '')
    .join('')
    .trim()
}

/** One live child of the current round. */
interface RoundChild {
  readonly competitor: string
  readonly text: Promise<string>
}

/**
 * Host service backing the generated `ctx.remote.arena` namespace.
 */
export class ArenaController extends TypertRemoteService {
  static inject = ['typert']

  /** The current match, if any. */
  private match: ArenaMatch | undefined
  /** Children of the round in flight. */
  private round: readonly RoundChild[] | undefined

  /** @param ctx - Host context. */
  constructor(ctx: Context) {
    super(ctx, 'arenaController', { namespace: 'arena' })
  }

  /**
   * Start a match: mint the model state and fan out the angles round.
   * @param request - the brief and the parenting agent id.
   * @returns the initial snapshot.
   */
  @Remote('start')
  async start(request: ArenaStartRequest): Promise<ArenaStateValue> {
    if (this.match !== undefined) throw new RemoteError('arena/busy', 'a match is already running', {})
    const agents = this.ctx.get('agents')
    if (agents === undefined) throw new RemoteError('arena/spawn-failed', 'no agent registry is composed', {})
    const subagents = this.ctx.get('subagents')
    if (subagents === undefined) throw new RemoteError('arena/spawn-failed', 'no subagent provider is composed', {})
    const parent = agents.get(SessionId(request.parentAgentId))
    if (parent === undefined) throw new RemoteError('arena/spawn-failed', 'the parenting agent is unknown', {})
    this.match = startMatch(`arena-${Date.now()}`, request.brief)
    void this.runRound(parent)
    return this.snapshot([])
  }

  /**
   * The watching snapshot.
   * @returns the current model state and pending flags.
   */
  @Remote('state')
  async state(): Promise<ArenaStateValue> {
    return this.snapshot(this.round?.map(child => child.competitor) ?? [])
  }

  /**
   * Remove a competitor mid-match (the operator's kill).
   * @param request - the competitor to remove.
   * @returns the snapshot after removal.
   */
  @Remote('eliminate')
  async eliminate(request: ArenaEliminateRequest): Promise<ArenaStateValue> {
    if (this.match === undefined) throw new RemoteError('arena/no-match', 'no match is running', {})
    try {
      this.match = eliminate(this.match, request.competitor)
    } catch (error) {
      throw new RemoteError('arena/unknown-competitor', String(error), {})
    }
    return this.snapshot(this.round?.map(child => child.competitor) ?? [])
  }

  /**
   * Judge the winner and close the match.
   * @param request - the winning competitor.
   * @returns the durable record for the caller to persist.
   */
  @Remote('judge')
  async judge(request: ArenaJudgeRequest): Promise<ArenaRecordValue> {
    if (this.match === undefined) throw new RemoteError('arena/no-match', 'no match is running', {})
    let closed: ArenaMatch
    try {
      closed = judge(this.match, request.winner)
    } catch (error) {
      throw new RemoteError('arena/wrong-phase', String(error), {})
    }
    const record = matchRecord(closed)
    this.match = undefined
    this.round = undefined
    return { record, match: closed }
  }

  /** Snapshot the current state. */
  private snapshot(pending: readonly string[]): ArenaStateValue {
    return {
      match: this.match ?? startMatch('none', 'none'),
      pending,
      active: this.match !== undefined,
    }
  }

  /**
   * Run the current phase's round: one child per live competitor, folded into
   * the model on settle, then straight into the next phase. The final phase
   * rests for the operator's judgment.
   */
  private async runRound(parent: Agent): Promise<void> {
    const match = this.match
    if (match === undefined || match.phase === 'done') return
    const subagents = this.ctx.get('subagents')
    if (subagents === undefined) return
    const live = match.roster.filter(c => match.eliminated[c.id] === undefined)
    const rivals = match.rounds.length === 0
      ? ''
      : match.rounds[match.rounds.length - 1]?.submissions.map(s => `## ${s.competitor}\n\n${s.text}`).join('\n\n') ?? ''
    const phase = match.phase as 'angles' | 'critique' | 'final'
    const prompt = roundPrompt(phase, match.brief, rivals)
    const children: RoundChild[] = []
    for (const competitor of live) {
      // The persona names the child's seat (a persona-prefix id the provider
      // resolves); the competing stance rides the prompt itself, so the two
      // cannot desync.
      const instruction = PERSONA_INSTRUCTIONS[competitor.persona] ?? ''
      const promptWithStance = `${instruction}\n\n---\n\n${prompt}`
      const run = await subagents.start('spawn', {
        label: `arena ${competitor.label}`,
        prompt: [{ type: 'text', text: promptWithStance }],
        parent,
        signal: new AbortController().signal,
        persona: competitor.persona,
      }).catch(() => undefined)
      if (run === undefined) continue
      children.push({
        competitor: competitor.id,
        text: run.result.then(outputText).catch(() => ''),
      })
    }
    if (children.length === 0) {
      // Every child failed to start: the match cannot proceed.
      this.match = undefined
      return
    }
    this.round = children
    const settled = await Promise.all(children.map(async child => ({
      competitor: child.competitor,
      text: await child.text,
    } as ArenaSubmission)))
    const current = this.match
    this.round = undefined
    if (current === undefined || current.phase !== match.phase) return
    // A kill that landed while the round ran removes its submission from the
    // fold: the model requires exactly the live set, and a competitor the
    // operator removed mid-round is no longer live.
    const stillLive = new Set(
      current.roster.filter(c => current.eliminated[c.id] === undefined).map(c => c.id),
    )
    const submissions = settled.filter(submission => stillLive.has(submission.competitor))
    const folded = advance(current, { phase, submissions } satisfies ArenaRoundResult)
    if (typeof folded === 'string') return
    this.match = folded
    // angles → critique → final: chain into the next round while the phase
    // still moves. The final round runs once and RESTS — its fold leaves the
    // phase at `final`, which is the operator's judgment point, so chaining
    // would re-run it forever.
    if (folded.phase !== phase) void this.runRound(parent)
  }
}

export default ArenaController
