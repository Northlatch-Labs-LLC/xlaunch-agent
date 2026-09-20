/**
 * Computer Use: the agent sees the desktop and drives the pointer and the
 * keyboard of the machine the harness runs on.
 *
 * It is off until a person turns it on, in the `computer-use` settings
 * section. While on, the `computer` tool is registered; while off, the tool
 * does not exist, so a model cannot even ask. Every action that touches the
 * pointer or the keyboard goes through the approval seam unless the person
 * switched that off as well; looking at the screen never asks.
 *
 * The tool refuses to act without the operating system's consent. On macOS a
 * capture without Screen Recording shows only the wallpaper and an input event
 * without Accessibility is dropped, both silently, so consent is asked of the
 * system before every call instead of being inferred from a result.
 *
 * @module @xlaunch/computer-use
 */

import { Context, Service } from '@xlaunch/cordis'
import type { ImageAttachmentRef } from '@xlaunch/attachment'
import { AttachmentId } from '@xlaunch/attachment'
import type { ContentBlock } from '@xlaunch/llm'
import z from '@xlaunch/schemastery'
// Type-only: the optional ctx.settings merge. Without it the entry config stands.
import type {} from '@xlaunch/settings'
import { defineTool } from '@xlaunch/tools'
import type { PreToolDecision } from '@xlaunch/tools'
import * as darwin from './driver-darwin.ts'
import type { KeyModifier, PointerButton } from './driver-darwin.ts'

export { CHARACTER_KEY_CODES, KEY_CODES } from './driver-darwin.ts'
// The `computer-use/change` event declaration lives where Client faces can read it.
// Re-exported, not imported: declaration emit keeps an export and drops an empty import.
export type {} from './types.ts'
export type { DesktopProbe, KeyModifier, PointerButton } from './driver-darwin.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Desktop control for the machine the harness runs on. */
    computerUse: ComputerUse
  }
}

/** Settings namespace holding the Computer Use preferences. */
export const COMPUTER_USE_SETTINGS_NAMESPACE = 'computer-use'

/** Name of the model-facing tool. */
export const COMPUTER_TOOL_NAME = 'computer'

/** What a composition may write. Every field has a default, so a bare row mounts. */
export interface ConfigInput {
  readonly enabled?: boolean
  readonly confirmActions?: boolean
  readonly maxImageWidth?: number
}

/** The `computer-use` settings section. */
export interface Config {
  /** Whether the agent may see and drive the desktop at all. */
  readonly enabled: boolean
  /** Ask the person before every action that touches the pointer or the keyboard. */
  readonly confirmActions: boolean
  /** Width cap, in pixels, of the screen image handed to the model. */
  readonly maxImageWidth: number
}

const DEFAULTS = { enabled: false, confirmActions: true, maxImageWidth: 1280 } as const

/** Operating systems with a driver. */
const SUPPORTED_PLATFORMS: readonly NodeJS.Platform[] = ['darwin']

/** Actions that only look; they never ask and need no input consent. */
const OBSERVING_ACTIONS = ['screenshot'] as const
/** Actions that touch the pointer or the keyboard. */
const ACTING_ACTIONS = ['move', 'click', 'double_click', 'right_click', 'scroll', 'type', 'key'] as const
const ACTIONS = [...OBSERVING_ACTIONS, ...ACTING_ACTIONS] as const

const MODIFIERS: readonly KeyModifier[] = ['command', 'shift', 'option', 'control']

/** What the service reports about itself; every field is asked of the system, none assumed. */
export interface ComputerUseStatus {
  readonly platform: string
  /** Whether this operating system has a driver. */
  readonly supported: boolean
  readonly enabled: boolean
  readonly confirmActions: boolean
  /** Whether the `computer` tool is registered right now. */
  readonly toolRegistered: boolean
  /**
   * The system's consent answers. Absent on an unsupported platform; `error`
   * instead of answers when the system could not be asked.
   */
  readonly consent?:
    | { readonly ok: true; readonly screenRecording: boolean; readonly accessibility: boolean }
    | { readonly ok: false; readonly error: string }
}

/** How image coordinates of the latest screenshot map onto screen points. */
export interface Geometry {
  readonly imageWidth: number
  readonly imageHeight: number
  readonly pointsWidth: number
  readonly pointsHeight: number
}

/**
 * Convert a pixel of the latest screenshot to a screen point. The model reads
 * x and y off a downscaled image while the system addresses the display in
 * points, so this ratio is what decides where a click lands.
 * @param geometry - the screenshot and display sizes the pixel is read against.
 * @param x - horizontal pixel in the screenshot.
 * @param y - vertical pixel in the screenshot.
 * @returns the screen point.
 * @throws {RangeError} when the pixel is not finite or lies outside the screenshot.
 */
export function toScreenPoint(geometry: Geometry, x: number, y: number): { x: number; y: number } {
  if (!Number.isFinite(x) || !Number.isFinite(y)
    || x < 0 || y < 0 || x >= geometry.imageWidth || y >= geometry.imageHeight) {
    throw new RangeError(`(${x}, ${y}) is outside the ${geometry.imageWidth}x${geometry.imageHeight} screenshot`)
  }
  return {
    x: x * geometry.pointsWidth / geometry.imageWidth,
    y: y * geometry.pointsHeight / geometry.imageHeight,
  }
}

/** The structured outcome of one tool call. */
interface ComputerValue {
  action: string
  image?: {
    attachmentId: string
    mediaType: 'image/jpeg'
    bytes: number
    width: number
    height: number
  }
}

/** The Computer Use service. Registered as `ctx.computerUse`. */
export class ComputerUse extends Service {
  static Config: z<ConfigInput, Config> = z.object({
    enabled: z.boolean().default(DEFAULTS.enabled),
    confirmActions: z.boolean().default(DEFAULTS.confirmActions),
    maxImageWidth: z.number().step(1).min(320).max(3840).default(DEFAULTS.maxImageWidth),
  })

  static inject = ['tools']

  // TypeScript `private`, never `#private`: cordis invokes service methods
  // through a tracker proxy, and a hard-private access on a proxy receiver throws.
  private source: () => Config
  private unregister: (() => void) | undefined
  /** Latest screenshot geometry per agent; an action without one is refused. */
  private readonly geometry = new Map<string, Geometry>()

  /** @param ctx - host context. @param config - resolved entry configuration. */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'computerUse')
    this.source = () => config
    ctx.inject(['settings'], (settingsCtx) => {
      settingsCtx.settings.installSection(ctx, COMPUTER_USE_SETTINGS_NAMESPACE, ComputerUse.Config, config, {
        setSource: (current) => { this.source = current },
        onChange: () => { this.reconcile() },
      })
    })
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
      if (exec.name !== COMPUTER_TOOL_NAME || !this.source().confirmActions) return next()
      const args = typeof exec.arguments === 'object' && exec.arguments !== null
        ? exec.arguments as Record<string, unknown>
        : {}
      const { action } = args
      if (typeof action !== 'string' || !(ACTING_ACTIONS as readonly string[]).includes(action)) return next()
      return { kind: 'ask', reason: `The agent wants to ${describe(args)} on this computer.` }
    })
    ctx.effect(() => () => {
      this.unregister?.()
      this.unregister = undefined
    }, 'computer-use: tool registration')
    this.reconcile()
  }

  /**
   * Report where Computer Use stands, asking the system for its consent.
   * @param signal - cancels the consent probe.
   * @returns the status.
   */
  async status(signal?: AbortSignal): Promise<ComputerUseStatus> {
    const { enabled, confirmActions } = this.source()
    const supported = SUPPORTED_PLATFORMS.includes(process.platform)
    const base = {
      platform: process.platform, supported, enabled, confirmActions, toolRegistered: this.unregister !== undefined,
    }
    if (!supported) return base
    try {
      const { screenRecording, accessibility } = await darwin.probe(signal)
      return { ...base, consent: { ok: true, screenRecording, accessibility } }
    } catch (error: unknown) {
      return { ...base, consent: { ok: false, error: String(error) } }
    }
  }

  /** Register the tool while enabled on a supported platform, withdraw it otherwise. */
  private reconcile(): void {
    const wanted = this.source().enabled && SUPPORTED_PLATFORMS.includes(process.platform)
    if (wanted && this.unregister === undefined) this.unregister = this.register()
    if (!wanted && this.unregister !== undefined) {
      this.unregister()
      this.unregister = undefined
      this.geometry.clear()
    }
    this.ctx.emit('computer-use/change')
  }

  private register(): () => void {
    return this.ctx.tools.register(defineTool({
      name: COMPUTER_TOOL_NAME,
      description:
        'See and drive this computer\'s desktop. `screenshot` returns the main display as an image; every other '
        + 'action takes x and y in pixels OF THE LATEST SCREENSHOT, so take one first and again after anything '
        + 'changes. `click`, `double_click`, `right_click` and `move` act at x,y; `scroll` scrolls `lines` at x,y '
        + '(positive moves toward the end of the document); `type` types `text` into whatever has focus; `key` '
        + 'presses `key` (a name such as Return, Escape, Tab, ArrowDown, or one character) with optional '
        + '`modifiers`. The person may be asked to approve each action.',
      parameters: {
        action: { type: 'string', required: true, enum: [...ACTIONS], description: 'The operation to perform.' },
        x: { type: 'number', description: 'Horizontal pixel in the latest screenshot. Required by pointer actions.' },
        y: { type: 'number', description: 'Vertical pixel in the latest screenshot. Required by pointer actions.' },
        lines: { type: 'number', description: 'Lines to scroll. Required by scroll.' },
        text: { type: 'string', description: 'Text to type. Required by type.' },
        key: { type: 'string', description: 'Key name or one character. Required by key.' },
        modifiers: {
          type: 'array', items: { type: 'string', enum: [...MODIFIERS] },
          description: 'Modifier keys held during the key press.',
        },
      },
      // One pointer and one keyboard: concurrent calls would interleave.
      isConcurrencySafe: () => false,
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            action: { type: 'string', required: true },
            image: {
              type: 'object',
              additionalProperties: false,
              properties: {
                attachmentId: { type: 'string', required: true },
                mediaType: { type: 'string', enum: ['image/jpeg'], required: true },
                bytes: { type: 'integer', required: true },
                width: { type: 'integer', required: true },
                height: { type: 'integer', required: true },
              },
            },
          },
        },
        render: (_args, value: ComputerValue): ContentBlock[] => value.image === undefined
          ? [{ type: 'text', text: `${value.action} done. Take a screenshot to see the result.` }]
          : [
            {
              type: 'text',
              text: `Main display, ${value.image.width}x${value.image.height} px. Give x and y in these pixels.`,
            },
            { type: 'image', attachment: imageRef(value.image) },
          ],
      },
      execute: async (args, exec): Promise<ComputerValue> => {
        const owner = String(exec.agent?.id ?? 'default')
        const action = args.action
        const system = await darwin.probe(exec.signal)

        if (action === 'screenshot') {
          if (!system.screenRecording) {
            throw new Error('computer: this process has no Screen Recording permission, so a capture would show only the wallpaper. Grant it in System Settings, Privacy & Security, Screen Recording, then restart the harness.')
          }
          const attachments = this.ctx.get('attachments')
          if (attachments === undefined) {
            throw new Error('computer: no attachment service is mounted, so a screenshot cannot be handed to the model')
          }
          const shot = await darwin.capture(this.source().maxImageWidth, exec.signal)
          const ref = await attachments.saveImage({ data: shot.jpeg, mediaType: 'image/jpeg', name: 'screen.jpg' })
          // The attachment service may normalize the image again, so the
          // geometry is taken from what the model will actually receive.
          this.geometry.set(owner, {
            imageWidth: ref.width, imageHeight: ref.height, pointsWidth: system.width, pointsHeight: system.height,
          })
          return {
            action,
            image: {
              attachmentId: String(ref.attachmentId), mediaType: 'image/jpeg',
              bytes: ref.bytes, width: ref.width, height: ref.height,
            },
          }
        }

        if (!system.accessibility) {
          throw new Error('computer: this process has no Accessibility permission, so the system would drop the input. Grant it in System Settings, Privacy & Security, Accessibility, then restart the harness.')
        }
        const need = <Field extends 'text' | 'key'>(field: Field): string => {
          const value = args[field]
          if (typeof value !== 'string' || value === '') throw new Error(`computer: "${field}" is required for "${action}"`)
          return value
        }
        /** Convert x,y of the latest screenshot to screen points, refusing anything outside it. */
        const point = (): { x: number; y: number } => {
          const geometry = this.geometry.get(owner)
          if (geometry === undefined) throw new Error(`computer: take a screenshot before "${action}"; x and y are read against it`)
          const { x, y } = args
          if (typeof x !== 'number' || typeof y !== 'number') throw new Error(`computer: "x" and "y" are required for "${action}"`)
          try {
            return toScreenPoint(geometry, x, y)
          } catch (error: unknown) {
            throw new Error(`computer: ${error instanceof Error ? error.message : String(error)}`)
          }
        }
        const press = async (button: PointerButton, count: 1 | 2): Promise<void> => {
          const at = point()
          await darwin.click(at.x, at.y, button, count, exec.signal)
        }

        switch (action) {
          case 'move': {
            const at = point()
            await darwin.move(at.x, at.y, exec.signal)
            break
          }
          case 'click': await press('left', 1); break
          case 'double_click': await press('left', 2); break
          case 'right_click': await press('right', 1); break
          case 'scroll': {
            const at = point()
            if (typeof args.lines !== 'number' || !Number.isFinite(args.lines) || args.lines === 0) {
              throw new Error('computer: "lines" is required for "scroll" and is a non-zero number')
            }
            await darwin.scroll(at.x, at.y, Math.round(args.lines), exec.signal)
            break
          }
          case 'type': await darwin.typeText(need('text'), exec.signal); break
          case 'key': {
            const modifiers = (args.modifiers ?? []).filter((name): name is KeyModifier => (
              (MODIFIERS as readonly string[]).includes(name)))
            await darwin.pressKey(need('key'), modifiers, exec.signal)
            break
          }
          default:
            throw new Error(`computer: unknown action "${String(action)}"; expected one of ${ACTIONS.join(', ')}`)
        }
        return { action }
      },
    }))
  }
}

/** Say in words what an acting call will do, for the approval prompt. */
function describe(args: Record<string, unknown>): string {
  const at = typeof args.x === 'number' && typeof args.y === 'number' ? ` at (${args.x}, ${args.y})` : ''
  switch (args.action) {
    case 'type': return `type ${JSON.stringify(String(args.text ?? ''))}`
    case 'key': {
      const held = Array.isArray(args.modifiers) ? args.modifiers.map(String) : []
      return `press ${[...held, String(args.key ?? '')].join('+')}`
    }
    case 'scroll': return `scroll ${String(args.lines ?? '')} lines${at}`
    case 'move': return `move the pointer${at}`
    case 'double_click': return `double-click${at}`
    case 'right_click': return `right-click${at}`
    default: return `click${at}`
  }
}

/** Re-brand a structured image outcome into the attachment reference an image block carries. */
function imageRef(image: NonNullable<ComputerValue['image']>): ImageAttachmentRef {
  return {
    attachmentId: AttachmentId(image.attachmentId),
    mediaType: image.mediaType,
    bytes: image.bytes,
    width: image.width,
    height: image.height,
  }
}

export default ComputerUse
