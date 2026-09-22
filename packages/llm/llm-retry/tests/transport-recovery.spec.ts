import { createUserMessage, expandAssistantStream } from '@xlaunch/llm'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'
import AgentLoop from '@xlaunch/agent-loop'
import { mountAgentLoopTestDependencies } from '@xlaunch/agent-loop-testkit'
import * as LlmGateway from '@xlaunch/llm-gateway'
import type { MockLlmBehavior, MockLlmServer } from '@xlaunch/llm-mock-server'
import { startMockLlmServer } from '@xlaunch/llm-mock-server'
import { SessionId } from '@xlaunch/session'
import type { SessionEvent } from '@xlaunch/session'
import * as Retry from '../src/index.ts'

let context: Context | undefined
const servers: MockLlmServer[] = []

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  await Promise.all(servers.splice(0).map(server => server.close()))
})

async function start(
  sequence: readonly MockLlmBehavior[],
  options: Omit<Parameters<typeof startMockLlmServer>[0], 'sequence'> = {},
): Promise<MockLlmServer> {
  const server = await startMockLlmServer({ sequence, ...options })
  servers.push(server)
  return server
}

/** The key the mock server accepts. */
const MOCK_KEY = 'mock-key'

async function harness(
  baseURL: string,
  options: { streamIdleTimeoutMs?: number; initialDelayMs?: number } = {},
): Promise<Context> {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  // The adapter resolves a route's key through the credentials service, not
  // from the environment, so a stubbed variable never reaches it: without a
  // provider mounted it sends no bearer token and every attempt dies at the
  // mock server's 401, before any of the transport faults under test.
  ctx.provide('credentials', {
    resolve: (ref: string) => Promise.resolve(
      ref === 'XLAUNCH_API_KEY' ? { value: MOCK_KEY, source: 'env' } : undefined,
    ),
  } as never)
  // The base bundle's declared `xlaunch` route, pointed at the fault server.
  await ctx.plugin(LlmGateway, {
    apiKeyEnv: 'XLAUNCH_API_KEY',
    baseURL,
    models: [{ id: 'mock-model' }],
    ...options.streamIdleTimeoutMs === undefined ? {} : { timeoutMs: options.streamIdleTimeoutMs },
    retryPolicy: {
      mode: 'normal',
      maxRetries: 2,
      backoff: {
        initialDelayMs: options.initialDelayMs ?? 10,
        maxDelayMs: options.initialDelayMs ?? 10,
        jitterRatio: 0,
      },
    },
  })
  await ctx.plugin(Retry)
  await ctx.plugin(AgentLoop, { agents: [] })
  return ctx
}

function waitForIdle(_ctx: Context, agent: Agent): Promise<void> {
  return agent.whenIdle()
}

function sendAndWait(ctx: Context, agent: Agent): Promise<void> {
  const idle = waitForIdle(ctx, agent)
  agent.followup(createUserMessage({ content: [{ type: 'text', text: 'recover through the provider boundary' }], source: { kind: 'user' } }))
  return idle
}

function finalAssistantText(agent: Agent): string | undefined {
  const message = agent.session.deriveMessages().at(-1)
  if (message?.role !== 'assistant') return undefined
  return message.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('')
}

async function unusedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  return port
}

describe('bounded retry through the real gateway HTTP/SSE adapter', () => {
  it('recovers from a true refused connection after the endpoint starts during backoff', async () => {
    const port = await unusedPort()
    context = await harness(`http://127.0.0.1:${port}`, { initialDelayMs: 100 })
    const agent = await context.agentLoop.create(SessionId('wire-refused'), {
      provider: 'xlaunch',
      model: 'mock-model',
    })
    let recoveryServer: Promise<MockLlmServer> | undefined
    context.on('session/event', (session, event) => {
      if (session !== agent.session || event.type !== 'llm/retry' || event.data.retry !== 1) return
      recoveryServer = start(['success'], { port, apiKey: MOCK_KEY, successText: 'connected after retry' })
    })

    await sendAndWait(context, agent)
    const server = await recoveryServer

    expect(server).toBeDefined()
    expect(server?.requests).toHaveLength(1)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'step/start')
      .map(event => [event.data.turn, event.data.step]))
      .toEqual([[1, 1]])
    expect(agent.session.snapshotEvents().filter(event => event.type === 'llm/retry').map(event => event.data.failure.code))
      .toEqual(['TRANSPORT'])
    expect(finalAssistantText(agent)).toBe('connected after retry')
  })

  // The attempt records what the provider actually sent, and nothing else: a
  // bare disconnect arrives before any chunk, so only the error finish is
  // recorded; a disconnect after one text block records that block opening,
  // its text, its close, and then the error finish. No accounting is invented
  // for an attempt the provider never accounted for.
  it.each([
    ['stream_disconnect', 1] as const,
    ['partial_disconnect', 4] as const,
  ])('retries %s without committing failed chunks', async (behavior, failedChunkCount) => {
    const server = await start([behavior, 'success'], {
      apiKey: MOCK_KEY,
      partialText: 'discard me',
      chunkSize: 100,
      disconnectDelayMs: 20,
      successText: 'recovered response',
    })
    context = await harness(server.baseURL)
    const agent = await context.agentLoop.create(SessionId(`wire-${behavior}`), {
      provider: 'xlaunch',
      model: 'mock-model',
    })

    await sendAndWait(context, agent)

    expect(server.requests).toHaveLength(2)
    expect(server.requests[0]?.body).toEqual(server.requests[1]?.body)
    const retryEvent = agent.session.snapshotEvents().find(event => event.type === 'llm/retry')
    const failedAttempts = agent.session.snapshotEvents().filter((event): event is SessionEvent<'assistant/attempt'> =>
      event.type === 'assistant/attempt'
      && retryEvent !== undefined
      && event.seq < retryEvent.seq,
    )
    expect(failedAttempts).toHaveLength(1)
    expect(expandAssistantStream(failedAttempts[0]!.data.stream)).toHaveLength(failedChunkCount)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'assistant/message')
      .map(event => [event.data.turn, event.data.step]))
      .toEqual([[1, 1]])
    expect(agent.session.snapshotEvents().filter(event => event.type === 'llm/retry').map(event => event.data.failure.code))
      .toEqual(['TRANSPORT'])
    expect(finalAssistantText(agent)).toBe('recovered response')
  })

  it('retries a wire-valid content-less completion without committing an empty message', async () => {
    const server = await start(['empty', 'success'], {
      apiKey: MOCK_KEY,
      successText: 'recovered from empty',
    })
    context = await harness(server.baseURL)
    const agent = await context.agentLoop.create(SessionId('wire-empty'), {
      provider: 'xlaunch',
      model: 'mock-model',
    })

    await sendAndWait(context, agent)

    expect(server.requests).toHaveLength(2)
    expect(server.requests[0]?.body).toEqual(server.requests[1]?.body)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'llm/retry').map(event => event.data.failure.code))
      .toEqual(['EMPTY_RESPONSE'])
    expect(agent.session.snapshotEvents().filter(event => event.type === 'assistant/message')
      .map(event => [event.data.turn, event.data.step]))
      .toEqual([[1, 1]])
    expect(agent.session.snapshotEvents().at(-1)).toMatchObject({
      type: 'turn/end',
      data: { reason: { kind: 'completed' } },
    })
    expect(finalAssistantText(agent)).toBe('recovered from empty')
  })

  it('retries a clean partial EOF as TRANSPORT without committing the truncated text', async () => {
    const server = await start(['partial_eof', 'success'], {
      apiKey: MOCK_KEY,
      partialText: 'discarded clean eof',
      chunkSize: 100,
      successText: 'recovered after clean eof',
    })
    context = await harness(server.baseURL)
    const agent = await context.agentLoop.create(SessionId('wire-partial-eof'), {
      provider: 'xlaunch',
      model: 'mock-model',
    })

    await sendAndWait(context, agent)

    // gateway reads a body that ends before its finish_reason as a broken
    // transport, so the truncated attempt is recorded and retried, never
    // committed as a message.
    expect(server.requests).toHaveLength(2)
    const attempt = agent.session.snapshotEvents().find(event => event.type === 'assistant/attempt' && event.data.turn === 1)
    const chunks = attempt?.type === 'assistant/attempt' ? expandAssistantStream(attempt.data.stream) : []
    // The mock ends the body without a terminal chunk, so it reports no usage
    // and none is recorded.
    expect(chunks.map(entry => entry.chunk.type)).toEqual(['block-start', 'text-delta', 'block-end', 'finish'])
    expect(chunks.at(-1)?.chunk).toMatchObject({
      type: 'finish',
      reason: { kind: 'error', failure: { message: 'Stream ended without finish_reason', code: 'TRANSPORT' } },
    })
    expect(agent.session.snapshotEvents().filter(event => event.type === 'llm/retry').map(event => event.data.failure.code))
      .toEqual(['TRANSPORT'])
    expect(agent.session.snapshotEvents().filter(event => event.type === 'assistant/message')
      .map(event => [event.data.turn, event.data.step]))
      .toEqual([[1, 1]])
    expect(finalAssistantText(agent)).toBe('recovered after clean eof')
  })

  it('turns a stalled body into TIMEOUT and succeeds on the next request', async () => {
    const server = await start(['stall', 'success'], {
      apiKey: MOCK_KEY,
      successText: 'recovered after timeout',
    })
    // This crosses the real HTTP idle timer, so leave scheduler slack between
    // the stalled attempt and the mock server's immediate successful response.
    context = await harness(server.baseURL, { streamIdleTimeoutMs: 1_000 })
    const agent = await context.agentLoop.create(SessionId('wire-stall'), {
      provider: 'xlaunch',
      model: 'mock-model',
    })

    await sendAndWait(context, agent)

    expect(server.requests.map(record => record.behavior)).toEqual(['stall', 'success'])
    expect(agent.session.snapshotEvents().filter(event => event.type === 'llm/retry').map(event => event.data.failure.code))
      .toEqual(['TIMEOUT'])
    expect(finalAssistantText(agent)).toBe('recovered after timeout')
  }, 10_000)

  it('stops after the configured transport retry budget is exhausted', async () => {
    const server = await start(['connection_reset', 'connection_reset', 'connection_reset'], {
      apiKey: MOCK_KEY,
    })
    context = await harness(server.baseURL)
    const agent = await context.agentLoop.create(SessionId('wire-exhausted'), {
      provider: 'xlaunch',
      model: 'mock-model',
    })

    await sendAndWait(context, agent)

    expect(server.requests).toHaveLength(3)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'step/start')).toHaveLength(1)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'llm/retry')).toHaveLength(2)
    const end = agent.session.snapshotEvents().at(-1)
    expect(end).toMatchObject({
      type: 'turn/end',
      data: { reason: { kind: 'error', error: { code: 'TRANSPORT' } } },
    })
    if (end?.type === 'turn/end' && end.data.reason.kind === 'error') {
      expect(end.data.reason.error.message).toContain('Connection error')
    }
  })
})
