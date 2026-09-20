/**
 * macOS desktop driver: screen capture through `screencapture`, and pointer and
 * keyboard input as CoreGraphics events posted from a JavaScript-for-Automation
 * script. No native module: both tools ship with the system.
 *
 * Coordinates here are in POINTS, the unit CoreGraphics events use, never in
 * pixels of a captured image; the caller converts.
 *
 * macOS gates both halves behind user consent. Without Screen Recording a
 * capture silently shows only the wallpaper, and without Accessibility a posted
 * event is silently dropped, so neither failure raises an error. {@link probe}
 * asks the system directly, and the caller refuses to act on a `false`.
 *
 * @module @xlaunch/computer-use/driver-darwin
 */

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OSASCRIPT = '/usr/bin/osascript'
const SCREENCAPTURE = '/usr/sbin/screencapture'
const SIPS = '/usr/bin/sips'

/** Deadline for any one system command; a hung helper must not wedge a tool call. */
const COMMAND_TIMEOUT_MS = 20_000

/** What the system reports about the main display and this process's consent. */
export interface DesktopProbe {
  /** Main display width in points. */
  readonly width: number
  /** Main display height in points. */
  readonly height: number
  /** Whether this process may capture other applications' windows. */
  readonly screenRecording: boolean
  /** Whether this process may post input events. */
  readonly accessibility: boolean
}

/** A captured frame of the main display. */
export interface DesktopCapture {
  readonly jpeg: Uint8Array
}

/** A mouse button the driver can press. */
export type PointerButton = 'left' | 'right'

/** Modifier keys held during a key press. */
export type KeyModifier = 'command' | 'shift' | 'option' | 'control'

/**
 * Virtual key codes of the named keys, from Carbon's `Events.h`
 * (`kVK_Return` = 0x24 and so on). Letters and digits are typed as text
 * instead, so only keys with no character of their own are listed.
 */
export const KEY_CODES: Readonly<Record<string, number>> = {
  Return: 36,
  Enter: 36,
  Tab: 48,
  Space: 49,
  Backspace: 51,
  Delete: 117,
  Escape: 53,
  ArrowLeft: 123,
  ArrowRight: 124,
  ArrowDown: 125,
  ArrowUp: 126,
  Home: 115,
  End: 119,
  PageUp: 116,
  PageDown: 121,
}

/**
 * Virtual key codes of the character keys on the ANSI layout (`kVK_ANSI_A` = 0
 * and so on). An application reads a shortcut from the key code, not from the
 * character, so Command+C must carry the C key's code to be Command+C.
 */
export const CHARACTER_KEY_CODES: Readonly<Record<string, number>> = {
  'a': 0, 's': 1, 'd': 2, 'f': 3, 'h': 4, 'g': 5, 'z': 6, 'x': 7, 'c': 8, 'v': 9, 'b': 11, 'q': 12, 'w': 13,
  'e': 14, 'r': 15, 'y': 16, 't': 17, '1': 18, '2': 19, '3': 20, '4': 21, '6': 22, '5': 23, '=': 24, '9': 25,
  '7': 26, '-': 27, '8': 28, '0': 29, ']': 30, 'o': 31, 'u': 32, '[': 33, 'i': 34, 'p': 35, 'l': 37, 'j': 38,
  '\'': 39, 'k': 40, ';': 41, '\\': 42, ',': 43, '/': 44, 'n': 45, 'm': 46, '.': 47, '`': 50,
}

/** CoreGraphics flag-mask constant name of each modifier. */
const MODIFIER_FLAGS: Readonly<Record<KeyModifier, string>> = {
  command: 'kCGEventFlagMaskCommand',
  shift: 'kCGEventFlagMaskShift',
  option: 'kCGEventFlagMaskAlternate',
  control: 'kCGEventFlagMaskControl',
}

function run(file: string, args: readonly string[], signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, [...args], { timeout: COMMAND_TIMEOUT_MS, signal, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error === null) resolve(stdout)
      else reject(new Error(`${file} failed: ${stderr.trim() === '' ? error.message : stderr.trim()}`))
    })
  })
}

/** Run one JavaScript-for-Automation script; its last expression is the output. */
function jxa(script: string, signal?: AbortSignal): Promise<string> {
  return run(OSASCRIPT, ['-l', 'JavaScript', '-e', script], signal)
}

/**
 * Ask the system for the main display's size and this process's consent.
 * @param signal - cancels the helper process.
 * @returns the display size in points and both consent answers.
 */
export async function probe(signal?: AbortSignal): Promise<DesktopProbe> {
  const out = await jxa(`
    ObjC.import('AppKit'); ObjC.import('CoreGraphics'); ObjC.import('ApplicationServices');
    ObjC.bindFunction('CGPreflightScreenCaptureAccess', ['bool', []]);
    ObjC.bindFunction('AXIsProcessTrusted', ['bool', []]);
    const size = $.NSScreen.mainScreen.frame.size;
    JSON.stringify({
      width: size.width, height: size.height,
      screenRecording: $.CGPreflightScreenCaptureAccess(), accessibility: $.AXIsProcessTrusted(),
    })`, signal)
  const parsed = JSON.parse(out) as Record<string, unknown>
  const { width, height, screenRecording, accessibility } = parsed
  if (typeof width !== 'number' || typeof height !== 'number'
    || typeof screenRecording !== 'boolean' || typeof accessibility !== 'boolean') {
    throw new Error(`the desktop probe answered in an unexpected shape: ${out.trim()}`)
  }
  return { width, height, screenRecording, accessibility }
}

/**
 * Capture the main display as a JPEG no wider than `maxWidth` pixels.
 * @param maxWidth - width cap in pixels; a narrower display is not enlarged.
 * @param signal - cancels the helper processes.
 * @returns the JPEG bytes.
 */
export async function capture(maxWidth: number, signal?: AbortSignal): Promise<DesktopCapture> {
  const dir = await mkdtemp(join(tmpdir(), 'xlaunch-capture-'))
  const file = join(dir, 'screen.jpg')
  try {
    // -x: no shutter sound. -m: the main display only, which is the one the
    // probe measured and pointer coordinates address.
    await run(SCREENCAPTURE, ['-x', '-m', '-t', 'jpg', file], signal)
    // sips -Z caps the longer side; the main display is landscape or square in
    // every supported arrangement, and -Z never enlarges.
    await run(SIPS, ['-Z', String(maxWidth), file], signal)
    return { jpeg: await readFile(file) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** JXA preamble shared by every input script. */
const INPUT_PREAMBLE = `ObjC.import('CoreGraphics');
  const post = (event) => { $.CGEventPost($.kCGHIDEventTap, event) };`

/**
 * Move the pointer.
 * @param x - horizontal position in points.
 * @param y - vertical position in points.
 * @param signal - cancels the helper process.
 */
export async function move(x: number, y: number, signal?: AbortSignal): Promise<void> {
  await jxa(`${INPUT_PREAMBLE}
    post($.CGEventCreateMouseEvent($(), $.kCGEventMouseMoved, { x: ${x}, y: ${y} }, $.kCGMouseButtonLeft));`, signal)
}

/**
 * Click at a position.
 * @param x - horizontal position in points.
 * @param y - vertical position in points.
 * @param button - which button.
 * @param count - 1 for a click, 2 for a double click.
 * @param signal - cancels the helper process.
 */
export async function click(
  x: number, y: number, button: PointerButton, count: 1 | 2, signal?: AbortSignal,
): Promise<void> {
  const [down, up, which] = button === 'left'
    ? ['kCGEventLeftMouseDown', 'kCGEventLeftMouseUp', 'kCGMouseButtonLeft']
    : ['kCGEventRightMouseDown', 'kCGEventRightMouseUp', 'kCGMouseButtonRight']
  await jxa(`${INPUT_PREAMBLE}
    const at = { x: ${x}, y: ${y} };
    post($.CGEventCreateMouseEvent($(), $.kCGEventMouseMoved, at, $.${which}));
    for (let press = 1; press <= ${count}; press += 1) {
      for (const type of [$.${down}, $.${up}]) {
        const event = $.CGEventCreateMouseEvent($(), type, at, $.${which});
        // The click-state field is what makes the second press a double click.
        $.CGEventSetIntegerValueField(event, $.kCGMouseEventClickState, press);
        post(event);
      }
    }`, signal)
}

/**
 * Scroll at a position.
 * @param x - horizontal position in points.
 * @param y - vertical position in points.
 * @param lines - lines to scroll; positive scrolls the content up (toward the end of the document).
 * @param signal - cancels the helper process.
 */
export async function scroll(x: number, y: number, lines: number, signal?: AbortSignal): Promise<void> {
  await jxa(`${INPUT_PREAMBLE}
    post($.CGEventCreateMouseEvent($(), $.kCGEventMouseMoved, { x: ${x}, y: ${y} }, $.kCGMouseButtonLeft));
    post($.CGEventCreateScrollWheelEvent2($(), $.kCGScrollEventUnitLine, 1, ${-lines}, 0, 0));`, signal)
}

/**
 * Type text into whatever has keyboard focus. The text rides the event as a
 * Unicode string, so it is independent of the active keyboard layout.
 * @param text - the text to type.
 * @param signal - cancels the helper process.
 */
export async function typeText(text: string, signal?: AbortSignal): Promise<void> {
  // The text reaches the script as a JSON literal, never by string splicing,
  // so no character in it can end the literal and run as script.
  await jxa(`${INPUT_PREAMBLE}
    const text = ${JSON.stringify(text)};
    // One event pair per UTF-16 unit run of at most 20: the documented cap of
    // CGEventKeyboardSetUnicodeString.
    for (let start = 0; start < text.length; start += 20) {
      const chunk = text.slice(start, start + 20);
      for (const isDown of [true, false]) {
        const event = $.CGEventCreateKeyboardEvent($(), 0, isDown);
        $.CGEventKeyboardSetUnicodeString(event, chunk.length, chunk);
        post(event);
      }
    }`, signal)
}

/**
 * Press one key, optionally with modifiers held.
 * @param key - a name from {@link KEY_CODES}, or one character.
 * @param modifiers - modifier keys held during the press.
 * @param signal - cancels the helper process.
 * @throws when the key is neither a known name nor a character this layout has a key for.
 */
export async function pressKey(key: string, modifiers: readonly KeyModifier[], signal?: AbortSignal): Promise<void> {
  const code = KEY_CODES[key] ?? CHARACTER_KEY_CODES[key.toLowerCase()]
  if (code === undefined) {
    // A character with no key of its own cannot form a shortcut; on its own it
    // is simply text.
    if ([...key].length === 1 && modifiers.length === 0) return typeText(key, signal)
    throw new Error(
      `unknown key "${key}"; use one of ${Object.keys(KEY_CODES).join(', ')}, or a character on the ANSI layout`,
    )
  }
  const flags = modifiers.map(modifier => `$.${MODIFIER_FLAGS[modifier]}`).join(' | ') || '0'
  await jxa(`${INPUT_PREAMBLE}
    for (const isDown of [true, false]) {
      const event = $.CGEventCreateKeyboardEvent($(), ${code}, isDown);
      $.CGEventSetFlags(event, ${flags});
      post(event);
    }`, signal)
}
