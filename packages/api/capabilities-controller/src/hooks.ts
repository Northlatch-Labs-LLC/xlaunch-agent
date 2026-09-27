/**
 * Host owner of the user's command hooks: the `hooks` settings section holds
 * the hook map in the same event-to-matcher-group shape a Claude Code
 * `hooks.json` does, and this service keeps one mounted
 * `@xlaunch/hooks-claude-code` bridge in step with it.
 *
 * The bridge parses its config once, at load, so a change remounts it. An
 * empty map mounts nothing: no bridge runs, and no listener sits on the tool
 * and prompt extension points for nothing.
 *
 * @module @xlaunch/api-capabilities-controller/hooks
 */

import type { Context } from '@xlaunch/cordis'
import * as hooksBridge from '@xlaunch/hooks-claude-code'
import { CLAUDE_EVENTS, MATCHERLESS_EVENTS, parseClaudeCodeConfig } from '@xlaunch/hooks-claude-code'
import z from '@xlaunch/schemastery'
// Type-only: the optional ctx.settings merge. Without it no hook is managed.
import type {} from '@xlaunch/settings'
import { Remote, TypertRemoteService } from '@xlaunch/typert-protocol'
import type { HookGroupValue, HooksStatusValue } from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the `hooks` Remote namespace and the managed hook bridge. */
    hooksController: HooksController
  }
}

/** Settings namespace holding the user's hooks. */
export const HOOKS_SETTINGS_NAMESPACE = 'hooks'

/** One command a hook group runs. */
export interface HookCommandEntry {
  /** Hook type; only `command` hooks run. */
  readonly type: string
  readonly command: string
  /** Seconds before the hook is stopped; the bridge default applies when omitted. */
  readonly timeout?: number
}

/** One matcher group of one event. */
export interface HookGroupEntry {
  /** Regular expression over the event's subject, such as a tool name; omitted matches everything. */
  readonly matcher?: string
  readonly hooks: HookCommandEntry[]
}

/** The `hooks` settings section. */
export interface HooksSettings {
  /** Event name to its matcher groups. */
  readonly hooks: Record<string, HookGroupEntry[]>
}

/** Schema of the `hooks` settings section. */
export const HooksSettingsSchema = z.object({
  hooks: z.dict(z.array(z.object({
    matcher: z.string(),
    hooks: z.array(z.object({
      type: z.string().default('command'),
      command: z.string().required(),
      timeout: z.number().min(1),
    })).default([]),
  }))).default({}),
}) as unknown as z<HooksSettings>

/**
 * Reject a hook map the bridge would not run as written. The bridge ignores
 * an event it does not know, which would leave a hook stored and silently
 * dead; here that is an error. A matcher that is not a valid regular
 * expression is rejected by the bridge's own parser.
 * @param settings - the resolved section, schema-valid by construction.
 * @throws {TypeError} naming the unknown event; {@link SyntaxError} for a bad matcher.
 */
export function assertServiceableHooks(settings: HooksSettings): void {
  const known: readonly string[] = CLAUDE_EVENTS
  for (const event of Object.keys(settings.hooks)) {
    if (!known.includes(event)) {
      throw new TypeError(`hooks.hooks names the event "${event}"; the events that run are ${known.join(', ')}`)
    }
  }
  parseClaudeCodeConfig(settings.hooks)
}

/** Host service backing the generated `ctx.remote.hooks` namespace. */
export class HooksController extends TypertRemoteService {
  static inject = ['typert']

  private source: () => HooksSettings = () => ({ hooks: {} })
  private mounted: { readonly fingerprint: string; readonly dispose: () => void } | undefined
  private mountError: string | undefined

  /** @param ctx - Host context the bridge mounts on. */
  constructor(ctx: Context) {
    super(ctx, 'hooksController', { namespace: 'hooks' })
    const entry: HooksSettings = { hooks: {} }
    ctx.inject(['settings'], (settingsCtx) => {
      settingsCtx.settings.installSection(ctx, HOOKS_SETTINGS_NAMESPACE, HooksSettingsSchema, entry, {
        validate: assertServiceableHooks,
        setSource: (current) => { this.source = current },
        onChange: () => { this.reconcile() },
      })
    })
    ctx.effect(() => () => {
      this.mounted?.dispose()
      this.mounted = undefined
    }, 'hooks: managed bridge')
  }

  /**
   * Report the events that can carry hooks, the configured groups, and whether
   * the bridge that runs them is mounted.
   * @returns the hook configuration and the bridge state.
   */
  @Remote
  // oxlint-disable-next-line typescript/require-await -- the @Remote contract hands the caller a promise; this body is synchronous
  async status(): Promise<HooksStatusValue> {
    const { hooks } = this.source()
    const groups: HookGroupValue[] = []
    for (const event of CLAUDE_EVENTS) {
      (hooks[event] ?? []).forEach((group, index) => {
        groups.push({
          event,
          index,
          ...group.matcher === undefined ? {} : { matcher: group.matcher },
          hooks: group.hooks.map(hook => ({
            command: hook.command,
            runs: hook.type === 'command',
            ...hook.timeout === undefined ? {} : { timeoutSec: hook.timeout },
          })),
        })
      })
    }
    return {
      events: [...CLAUDE_EVENTS],
      matcherlessEvents: [...MATCHERLESS_EVENTS],
      groups,
      bridge: groups.length === 0 ? { state: 'idle' } : this.bridgeState(),
    }
  }

  /**
   * Whether the mounted bridge can run. The bridge activates only once the
   * services it injects exist; until then its fiber waits and no hook fires,
   * which must not be reported as running.
   */
  private bridgeState(): HooksStatusValue['bridge'] {
    if (this.mountError !== undefined) return { state: 'failed', error: this.mountError }
    const missing = hooksBridge.inject.filter(service => this.ctx.get(service) === undefined)
    if (missing.length > 0) {
      return { state: 'failed', error: `hooks cannot run: this deployment does not mount ${missing.join(', ')}` }
    }
    return { state: 'running' }
  }

  /** Bring the mounted bridge in step with the settings section. */
  private reconcile(): void {
    const { hooks } = this.source()
    const fingerprint = JSON.stringify(hooks)
    if (this.mounted?.fingerprint !== fingerprint) {
      this.mounted?.dispose()
      this.mounted = undefined
      this.mountError = undefined
      if (Object.values(hooks).some(groups => groups.length > 0)) {
        try {
          const fiber = this.ctx.plugin(hooksBridge, { hooks })
          this.mounted = { fingerprint, dispose: () => { void fiber.dispose() } }
        } catch (error: unknown) {
          this.mountError = String(error)
        }
      }
    }
    this.ctx.emit('hooks/change')
  }
}

export default HooksController
