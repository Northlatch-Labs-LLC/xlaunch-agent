/**
 * Host owner of the user's own slash commands: the `user-commands` settings
 * section is the list, and each entry is registered in the real command
 * registry, so a user command is discovered, completed, recorded and executed
 * exactly like a built-in one.
 *
 * A user command is a prompt template. Running it queues the expanded prompt
 * as an ordinary user turn; the command itself never talks to the model.
 *
 * @module @xlaunch/api-capabilities-controller/user-commands
 */

import type { Context } from '@xlaunch/cordis'
import type { CommandInvocation, CommandResult } from '@xlaunch/commands'
import { createUserMessage } from '@xlaunch/llm'
import z from '@xlaunch/schemastery'
// Type-only: the optional ctx.settings merge. Without it no command is managed.
import type {} from '@xlaunch/settings'
import { Remote, TypertRemoteService } from '@xlaunch/typert-protocol'
import type { UserCommandValue, UserCommandsStatusValue } from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the `userCommands` Remote namespace and the managed registrations. */
    userCommandsController: UserCommandsController
  }
}

/** Settings namespace holding the user's commands. */
export const USER_COMMANDS_SETTINGS_NAMESPACE = 'user-commands'

/** Where the text typed after the command name goes inside a prompt template. */
export const ARGUMENTS_PLACEHOLDER = '$ARGUMENTS'

/** The registry's own name rule, bounded so a name stays typeable. */
const COMMAND_NAME = /^[a-z][a-z0-9_-]{0,31}$/u

/** One user command as the settings document stores it. */
export interface UserCommandEntry {
  /** Lowercase name without the leading slash. */
  readonly name: string
  /** One line shown in the command list. */
  readonly description: string
  /** The prompt sent when the command runs; may contain {@link ARGUMENTS_PLACEHOLDER}. */
  readonly prompt: string
}

/** The `user-commands` settings section. */
export interface UserCommandsSettings {
  readonly commands: UserCommandEntry[]
}

/** Schema of the `user-commands` settings section. */
export const UserCommandsSettingsSchema = z.object({
  commands: z.array(z.object({
    name: z.string().required().pattern(COMMAND_NAME),
    description: z.string().required(),
    prompt: z.string().required(),
  })).default([]),
}) as unknown as z<UserCommandsSettings>

/**
 * Reject a command list the registry could not hold.
 * @param settings - the resolved section, schema-valid by construction.
 * @throws {TypeError} naming the offending command.
 */
export function assertServiceableUserCommands(settings: UserCommandsSettings): void {
  const seen = new Set<string>()
  for (const command of settings.commands) {
    if (seen.has(command.name)) {
      throw new TypeError(`user-commands.commands lists "/${command.name}" twice`)
    }
    seen.add(command.name)
    if (command.description.trim() === '') {
      throw new TypeError(`user-commands.commands "/${command.name}" has an empty description`)
    }
    if (command.prompt.trim() === '') {
      throw new TypeError(`user-commands.commands "/${command.name}" has an empty prompt`)
    }
  }
}

/**
 * Expand a prompt template with what the user typed after the command name.
 * A template with the placeholder gets the input in its place, every
 * occurrence; one without it gets the input appended as its own paragraph, so
 * typed input is never silently dropped.
 * @param template - the stored prompt.
 * @param rawInput - the exact text following the command name.
 * @returns the prompt to send.
 */
export function expandPrompt(template: string, rawInput: string): string {
  const input = rawInput.trim()
  if (template.includes(ARGUMENTS_PLACEHOLDER)) return template.replaceAll(ARGUMENTS_PLACEHOLDER, input)
  return input === '' ? template : `${template}\n\n${input}`
}

/** One managed registration. */
interface ManagedCommand {
  /** The entry this registration was created from, serialized; a differing value means re-register. */
  readonly fingerprint: string
  /** Why the registry refused the command; undefined while it is registered. */
  readonly error: string | undefined
  readonly dispose: () => void
}

/** Host service backing the generated `ctx.remote.userCommands` namespace. */
export class UserCommandsController extends TypertRemoteService {
  static inject = ['typert', 'commands']

  private source: () => UserCommandsSettings = () => ({ commands: [] })
  private readonly managed = new Map<string, ManagedCommand>()

  /** @param ctx - Host context whose command registry the user commands register into. */
  constructor(ctx: Context) {
    super(ctx, 'userCommandsController', { namespace: 'userCommands' })
    const entry: UserCommandsSettings = { commands: [] }
    ctx.inject(['settings'], (settingsCtx) => {
      settingsCtx.settings.installSection(ctx, USER_COMMANDS_SETTINGS_NAMESPACE, UserCommandsSettingsSchema, entry, {
        validate: assertServiceableUserCommands,
        setSource: (current) => { this.source = current },
        onChange: () => { this.reconcile() },
      })
    })
    ctx.effect(() => () => {
      for (const command of this.managed.values()) command.dispose()
      this.managed.clear()
    }, 'user-commands: managed registrations')
  }

  /**
   * Report every configured command and whether the registry holds it.
   * @returns the commands in their configured order.
   */
  @Remote
  // oxlint-disable-next-line typescript/require-await -- the @Remote contract hands the caller a promise; this body is synchronous
  async status(): Promise<UserCommandsStatusValue> {
    const commands: UserCommandValue[] = this.source().commands.map((command) => {
      const managed = this.managed.get(command.name)
      const error = managed === undefined ? 'the command is configured but was never registered' : managed.error
      return {
        name: command.name,
        description: command.description,
        prompt: command.prompt,
        registered: error === undefined,
        ...error === undefined ? {} : { error },
      }
    })
    return { commands }
  }

  /** Bring the registered commands in step with the settings section. */
  private reconcile(): void {
    const wanted = new Map(this.source().commands.map(command => [command.name, command]))
    for (const [name, managed] of this.managed) {
      const command = wanted.get(name)
      if (command !== undefined && JSON.stringify(command) === managed.fingerprint) continue
      managed.dispose()
      this.managed.delete(name)
    }
    for (const [name, command] of wanted) {
      if (!this.managed.has(name)) this.managed.set(name, this.register(command))
    }
    this.ctx.emit('user-commands/change')
  }

  private register(command: UserCommandEntry): ManagedCommand {
    const fingerprint = JSON.stringify(command)
    try {
      const dispose = this.ctx.commands.register({
        name: command.name,
        description: command.description,
        ...command.prompt.includes(ARGUMENTS_PLACEHOLDER) ? { input: { hint: 'arguments' } } : {},
        handler: invocation => run(command, invocation),
      })
      return { fingerprint, error: undefined, dispose }
    } catch (error: unknown) {
      // A name a plugin in the same layer already registered is the expected
      // refusal; the page shows the registry's own words for it.
      return { fingerprint, error: String(error), dispose: () => {} }
    }
  }
}

/** Queue the expanded prompt as the next user turn of the invoking agent. */
function run(command: UserCommandEntry, invocation: CommandInvocation): CommandResult {
  invocation.agent.followup(createUserMessage({
    content: [{ type: 'text', text: expandPrompt(command.prompt, invocation.rawInput) }],
    source: { kind: 'user' },
  }))
  return { kind: 'success' }
}

export default UserCommandsController
