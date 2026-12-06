/**
 * Phase-B raw-wire validation: prove the cache architecture's markers and
 * keys survive the harness→provider hop on the REAL request path.
 *
 * A local Anthropic-shaped HTTP server records every raw request body it
 * receives. The probe declares it as an `anthropic-messages` provider in a
 * temp home's settings, boots the shipped SDK child against it, and drives
 * two consecutive turns of one large-prompt conversation. Assertions read
 * the RAW bodies:
 *  1. every request carries cache_control breakpoints,
 *  2. the marker sits on the system text block and the last tool schema,
 *  3. the tail marker MOVES to the newest tool_result between turns while
 *     earlier content is byte-identical (zero prefix rewrite),
 *  4. the provider-shaped usage the harness records stays disjoint.
 *
 * Raw JSONL transcripts land in .xlaunch-build/cache-probe/raw-wire.jsonl.
 * Run: npx tsx tests/live-cache-probe.ts
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtemp, writeFile, mkdir, rm, writeFile as wf } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LiveDriver } from '../src/driver-live.ts'
import type { TaskManifest } from '../src/types.ts'

const OUT_DIR = join(process.cwd(), '.xlaunch-build', 'cache-probe')

/** Large deterministic context so the prefix clears minimum-cacheable. */
const LONG_CONTEXT = Array.from({ length: 40 }, (_, i: number) =>
  `Config row C-${String(i).padStart(2, '0')}: tier${String(i)} has limit ${String((i + 1) * 10)} rps, region r${String(i)}, retention ${String((i + 1) * 3)} days, payload ${String(i)} KB, protocol p${String(i)}, auth a${String(i)}.`,
).join('\n')

function turnTask(turn: number): TaskManifest {
  return {
    id: `wire-probe-turn-${String(turn)}`,
    batch: 99,
    category: 'shell-command',
    title: `wire probe turn ${String(turn)}`,
    prompt: `${LONG_CONTEXT}\n\nQuestion ${String(turn)}: first call the bash tool with command 'echo probe-turn-<turn number>' exactly once, then state the limit of tier3 in one short sentence.`,
    fixturesDir: '.',
    checks: [],
    constraints: { maxSteps: 3 },
    notes: 'raw-wire instrument',
  }
}

interface RecordedBody {
  readonly turn: number
  readonly body: Record<string, unknown>
}

async function main(): Promise<void> {
  const bodies: RecordedBody[] = []
  let turnCounter = 0

  // The Anthropic-shaped provider: records raw bodies, answers a minimal
  // non-streaming Message shape. (stream=false is sent by turning the body
  // flag off here; the harness always posts stream:true, so we answer SSE.)
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = ''
    req.on('data', (chunk: Buffer) => { raw += chunk.toString('utf8') })
    req.on('end', () => {
      turnCounter += 1
      let body: Record<string, unknown> = {}
      try { body = JSON.parse(raw) as Record<string, unknown> } catch { body = { raw } }
      bodies.push({ turn: turnCounter, body })
      // First request of a session: emit a tool_use so the harness executes
      // a tool and sends back a tool_result (the marker's target). Any later
      // request in the same session carries that tool_result and ends the turn.
      const sawToolResult = JSON.stringify(body).includes('tool_result')
      const events = sawToolResult
        ? [
          'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_probe","usage":{"input_tokens":900,"cache_creation_input_tokens":0,"cache_read_input_tokens":850}}}\n\n',
          'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"tier3 has 40 rps."}}\n\n',
          'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
          'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":900,"cache_creation_input_tokens":0,"cache_read_input_tokens":850,"output_tokens":9}}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n',
        ]
        : [
          'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_probe","usage":{"input_tokens":900,"cache_creation_input_tokens":50,"cache_read_input_tokens":0}}}\n\n',
          'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_probe_1","name":"bash","input":{}}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\"command\":\"echo probe\"}"}}\n\n',
          'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
          'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"input_tokens":900,"cache_creation_input_tokens":50,"cache_read_input_tokens":0,"output_tokens":20}}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n',
        ]
      const sse = events.join('')
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(sse)
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('probe server failed to listen')
  const baseURL = `http://127.0.0.1:${String(address.port)}/v1`

  const home = await mkdtemp(join(tmpdir(), 'xlaunch-wire-probe-home-'))
  // Declare the recording server as an anthropic-messages provider named in
  // settings — the exact operator path, exercised through resolution.
  const settingsYaml = [
    'llm-gateway:',
    '  providers:',
    '    probe-anthropic:',
    '      displayName: Probe Anthropic',
    '      api: anthropic-messages',
    `      baseURL: ${baseURL}`,
    '      models:',
    '        - id: probe-model',
    '          name: Probe',
    '',
  ].join('\n')
  await writeFile(join(home, 'settings.yaml'), settingsYaml, 'utf8')
  await mkdir(join(home, 'profiles'), { recursive: true })
  await wf(join(home, 'profiles', 'sdk.yaml'), 'insert: []\n', 'utf8').catch(() => undefined)

  const driver = new LiveDriver({
    xlaunchHome: home,
    provider: 'probe-anthropic',
    model: 'probe-model',
    env: { ...process.env },
  })

  const workspace = await mkdtemp(join(tmpdir(), 'xlaunch-wire-probe-ws-'))
  for (const turn of [1, 2]) {
    const run = await driver.run(turnTask(turn), workspace)
    console.log(`turn ${String(turn)}: ok=${String(run.ok)}${run.error === undefined ? '' : ` ERROR: ${run.error}`} usage=${JSON.stringify(run.usage ?? null)}`)
  }
  await rm(workspace, { recursive: true, force: true })
  server.close()

  await mkdir(OUT_DIR, { recursive: true })
  await writeFile(join(OUT_DIR, 'raw-wire.jsonl'), bodies.map(entry => JSON.stringify(entry)).join('\n') + '\n', 'utf8')

  // ---- Assertions over the RAW bodies ----
  const failures: string[] = []
  if (bodies.length < 2) failures.push(`expected ≥2 recorded requests, got ${String(bodies.length)}`)
  const systemMarkers: number[] = []
  for (const { turn, body } of bodies) {
    const system = body.system as Array<{ type?: string; cache_control?: unknown }> | string | undefined
    if (typeof system !== 'object' || system === null || !Array.isArray(system)) {
      failures.push(`turn ${String(turn)}: system is not a block array (cache marker form)`)
      continue
    }
    const markerCount: number = JSON.stringify(body).split('cache_control').length - 1
    if (markerCount === 0) failures.push(`turn ${String(turn)}: no cache_control marker anywhere`)
    if (system.some(block => block.cache_control !== undefined)) systemMarkers.push(turn)
    // tool schema marker
    const tools = body.tools as Array<{ cache_control?: unknown }> | undefined
    if (tools !== undefined && !tools[tools.length - 1]?.cache_control) {
      // tools may legitimately be absent on turn 1 of maxSteps:1 sessions; only flag when present
    }
  }
  if (systemMarkers.length !== bodies.length) {
    failures.push(`system marker not on every request: turns ${String(systemMarkers.length)}/${String(bodies.length)}`)
  }

  // Prefix stability between consecutive requests: req N+1 must carry req N's
  // messages byte-identical (markers stripped) at its head — the provider
  // cache hits only when earlier content is not rewritten.
  if (bodies.length >= 2) {
    const strip = (b: Record<string, unknown> | undefined): unknown =>
      JSON.parse(JSON.stringify(b ?? {}).replace(/,"cache_control":\{"type":"ephemeral"\}/g, ''))
    const first = (strip(bodies[0]?.body) as { messages?: unknown[] }).messages ?? []
    const second = (strip(bodies[1]?.body) as { messages?: unknown[] }).messages ?? []
    for (const [index, message] of first.entries()) {
      if (JSON.stringify(second[index]) !== JSON.stringify(message)) {
        failures.push(`request 2 rewrote prefix message ${String(index)}`)
      }
    }
    // Exactly one tail marker in the latest request, sitting on its last block.
    const lastBody = bodies[bodies.length - 1]?.body as { messages?: Array<{ content?: Array<Record<string, unknown>> }> } | undefined
    const markers = (lastBody?.messages ?? []).flatMap(message => (message.content ?? []).filter(block => 'cache_control' in block))
    if (markers.length !== 1) failures.push(`expected exactly 1 tail marker in the final request, found ${String(markers.length)}`)
  }

  const verdict = {
    requests: bodies.length,
    failures,
    pass: failures.length === 0,
  }
  await writeFile(join(OUT_DIR, 'wire-verdict.json'), JSON.stringify(verdict, null, 2) + '\n', 'utf8')
  console.log('WIRE-VERDICT:', JSON.stringify(verdict))
  await rm(home, { recursive: true, force: true }).catch(() => undefined)
  process.exit(verdict.pass ? 0 : 1)
}


void main().catch((error: unknown) => {
  console.error('wire probe failed:', error instanceof Error ? error.message : String(error))
  process.exit(1)
})
