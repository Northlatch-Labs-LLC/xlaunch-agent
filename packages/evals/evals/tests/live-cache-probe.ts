/**
 * Phase-B live validation: drive the SHIPPED stack (evals LiveDriver →
 * SDK child → gateway → provider) through a multi-turn conversation large
 * enough to cache, and capture the provider's own usage counters from the
 * session events into raw JSONL transcripts.
 *
 * Two arms:
 *  - A/B transcript: one session, 4 identical-content turns, whose usage
 *    trajectory (cache_creation → cache_read) is the provider's own
 *    testimony that prefix caching engaged.
 *
 * Every number in the report comes from these transcripts, not from any
 * blog. Run: npx tsx tests/live-cache-probe.ts
 * @module evals/live-cache-probe (instrument, not a spec — costs money)
 */

import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { liveCredentialFailure, LiveDriver, LIVE_GATEWAY_URL_ENV } from '../src/driver-live.ts'
import type { TaskManifest } from '../src/types.ts'

const OUT_DIR = join(process.cwd(), '.xlaunch-build', 'cache-probe')

/** The conversation prompt: deliberately large so the prefix clears the
 * provider's minimum cacheable length (512–4096 tokens by model). */
const LONG_CONTEXT = [
  'You are a configuration auditor. Memorize this configuration table and answer questions about it.',
  'Table C-7 (service tiers): alpha=free, beta=standard, gamma=premium, delta=enterprise.',
  'Table C-8 (regions): us-east=Virginia, us-west=Oregon, eu-central=Frankfurt, ap-south=Mumbai.',
  'Table C-9 (limits): alpha=10 rps, beta=100 rps, gamma=1000 rps, delta=10000 rps.',
  'Table C-10 (retention): alpha=1 day, beta=7 days, gamma=30 days, delta=365 days.',
  'Table C-11 (payloads): alpha=1 KB, beta=64 KB, gamma=1 MB, delta=1 GB.',
  'Table C-12 (protocols): alpha=http, beta=http+ws, gamma=http+ws+grpc, delta=all-of-them+mqtt.',
  'Table C-13 (auth): alpha=none, beta=api-key, gamma=oauth2, delta=oauth2+mTLS.',
].join('\n')

/** One task per turn: same long context prompt with a different question,
 * so the prefix is identical and only the tail grows. */
function turnTask(turn: number, question: string): TaskManifest {
  return {
    id: `cache-probe-turn-${String(turn)}`,
    batch: 99,
    category: 'shell-command',
    title: `cache probe turn ${String(turn)}`,
    prompt: `${LONG_CONTEXT}\n\nQuestion ${String(turn)}: ${question} Answer in one short sentence.`,
    fixturesDir: '.',
    checks: [],
    constraints: { maxSteps: 2 },
    notes: 'live cache probe instrument',
  }
}

const QUESTIONS = [
  'Which tier has 1000 rps?',
  'Which region is Frankfurt?',
  'Which tier retains data for 365 days?',
  'Which protocols does delta support?',
]

interface TurnRecord {
  readonly turn: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly billable: number
  readonly ok: boolean
  readonly error?: string
}

async function main(): Promise<void> {
  const failure = await liveCredentialFailure(process.env, {})
  if (failure !== undefined) {
    console.error(`live-cache-probe: credentials do not resolve: ${failure}`)
    process.exit(2)
  }
  if (process.env[LIVE_GATEWAY_URL_ENV] !== undefined) {
    console.error(`live-cache-probe: ${LIVE_GATEWAY_URL_ENV} is set; refusing to measure a non-production endpoint`)
    process.exit(2)
  }
  await mkdir(OUT_DIR, { recursive: true })
  const home = await mkdtemp(join(tmpdir(), 'xlaunch-cache-probe-home-'))
  const driver = new LiveDriver({ xlaunchHome: home, model: 'auto' })
  const records: TurnRecord[] = []
  const transcripts: unknown[] = []

  for (const [index, question] of QUESTIONS.entries()) {
    const task = turnTask(index + 1, question)
    const workspace = await mkdtemp(join(tmpdir(), 'xlaunch-cache-probe-ws-'))
    try {
      const run = await driver.run(task, workspace)
      transcripts.push({ turn: index + 1, task: task.id, run })
      const usage = run.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
      records.push({
        turn: index + 1,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
        billable: usage.inputTokens + usage.outputTokens,
        ok: run.ok,
        ...run.error === undefined ? {} : { error: run.error },
      })
      console.log(`turn ${String(index + 1)}: in=${String(usage.inputTokens)} out=${String(usage.outputTokens)} cacheRead=${String(usage.cacheReadTokens)} cacheWrite=${String(usage.cacheWriteTokens)} ok=${String(run.ok)}${run.error === undefined ? '' : ` ERROR: ${run.error}`}`)
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  }
  await rm(home, { recursive: true, force: true })

  await writeFile(join(OUT_DIR, 'transcript.jsonl'), transcripts.map(entry => JSON.stringify(entry)).join('\n') + '\n', 'utf8')
  await writeFile(join(OUT_DIR, 'usage.jsonl'), records.map(entry => JSON.stringify(entry)).join('\n') + '\n', 'utf8')

  // Trajectory summary — the provider's counters tell the caching story.
  const totalIn = records.reduce((sum, r) => sum + r.inputTokens, 0)
  const totalRead = records.reduce((sum, r) => sum + r.cacheReadTokens, 0)
  const totalWrite = records.reduce((sum, r) => sum + r.cacheWriteTokens, 0)
  const totalOut = records.reduce((sum, r) => sum + r.outputTokens, 0)
  const inputAll = totalIn + totalRead
  const summary = {
    turns: records.length,
    inputUncached: totalIn,
    cacheRead: totalRead,
    cacheWrite: totalWrite,
    output: totalOut,
    inputAll: inputAll,
    hitRatio: inputAll === 0 ? undefined : totalRead / inputAll,
    ok: records.every(r => r.ok),
  }
  await writeFile(join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
  console.log('SUMMARY:', JSON.stringify(summary))
}

void main().catch((error: unknown) => {
  console.error('live-cache-probe failed:', error instanceof Error ? error.message : String(error))
  process.exit(1)
})
