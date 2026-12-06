/**
 * The Xlaunch desktop shell. Electron boots the harness Web application as a
 * child process on the Node runtime the app ships, reads the authenticated
 * local URL it prints, and shows that one page in a window. The child owns the
 * whole plugin tree, so the shell stays a launcher: it never imports harness
 * packages and never speaks the harness protocol itself.
 *
 * @module xlaunch-desktop/main
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, Menu, nativeTheme, shell } from 'electron'

const here = dirname(fileURLToPath(import.meta.url))

/** How long to wait for the child to publish its URL before giving up. */
const BOOT_TIMEOUT_MS = 120_000

/** The authenticated local URL the harness prints once its server listens. */
const URL_PATTERN = /http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+/u

/** Milliseconds to wait for the busy probe when quitting. */
const BUSY_PROBE_TIMEOUT_MS = 250

let child: ChildProcess | undefined
let window: BrowserWindow | undefined

/**
 * Read the running projection the web app maintains on the root element
 * (`data-app-busy`, written by the client's DocumentTitle). The shell never
 * speaks the harness protocol; this one attribute is the whole contract.
 * @returns whether any session has a turn in flight, or null when the page
 *   could not answer in time (treated as not busy).
 */
async function isAppBusy(): Promise<boolean> {
  if (window === undefined) return false
  try {
    return await Promise.race([
      window.webContents.executeJavaScript(
        'document.documentElement.hasAttribute("data-app-busy")',
      ),
      new Promise<null>((resolveBusy) => {
        setTimeout(() => { resolveBusy(null) }, BUSY_PROBE_TIMEOUT_MS)
      }),
    ]) === true
  } catch {
    return false
  }
}

/**
 * Locate the built harness CLI entry. A packaged app carries the harness under
 * its resources directory; a development run reaches the repository copy.
 * @returns absolute path to `bin.js`.
 * @throws when neither location holds a built entry, which means the harness
 *   has not been built yet.
 */
function resolveHarnessEntry(): string {
  const candidates = [
    join(process.resourcesPath, 'harness', 'node_modules', '@xlaunch', 'cli', 'lib', 'bin.js'),
    resolve(here, '..', '..', 'cli', 'lib', 'bin.js'),
  ]
  const found = candidates.find(path => existsSync(path))
  if (found === undefined) {
    throw new Error(`no built harness entry found; looked in:\n${candidates.join('\n')}`)
  }
  return found
}

/**
 * Locate the Node binary that runs the harness. A packaged app carries the
 * release pinned in runtime.json under its resources; a development run uses
 * the `node` on the PATH, the same one that built the repository.
 * @returns the binary path, or the bare command for a development run.
 * @throws when the packaged runtime is missing, which means the app was built
 *   without `scripts/runtime.mjs`.
 */
function resolveNode(): string {
  if (!app.isPackaged) return process.platform === 'win32' ? 'node.exe' : 'node'
  const path = process.platform === 'win32'
    ? join(process.resourcesPath, 'node', 'node.exe')
    : join(process.resourcesPath, 'node', 'bin', 'node')
  if (!existsSync(path)) throw new Error(`the packaged Node runtime is missing at ${path}`)
  return path
}

/**
 * Start the harness Web application and resolve once it publishes its URL.
 * The app's own Node runs the child, so no Node install is required on the
 * user's machine and the harness meets the release it was tested on.
 * @returns the authenticated local URL to load.
 */
function startHarness(): Promise<string> {
  const entry = resolveHarnessEntry()
  const node = resolveNode()
  return new Promise<string>((resolvePromise, reject) => {
    // The child's cwd is the payload root (or the repository's apps/ in a
    // development run): a folder that exists and is not a person's project.
    // Port 0 asks the OS for a free port, so a harness already on the default
    // port (a terminal `xlaunch web`) never blocks the app from starting.
    const proc = spawn(node, [entry, 'web', '--no-open', '--port', '0'], {
      cwd: entry.includes(`${sep}node_modules${sep}`) ? entry.slice(0, entry.indexOf(`${sep}node_modules${sep}`)) : dirname(dirname(dirname(entry))),
      // The environment passes through unchanged. No gateway address is forced
      // here: it already carries XLAUNCH_GATEWAY_URL when the launcher was told
      // to override, and without one the harness uses its own settings and
      // shipped default — an address chosen by the shell would silently outrank
      // both.
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child = proc
    const timer = setTimeout(() => {
      reject(new Error('the harness did not publish a URL within two minutes'))
    }, BOOT_TIMEOUT_MS)
    let settled = false
    /**
     * Scan child output for the published URL and settle once. The echoed
     * copy is REDACTED first (audit S3/A3): the authenticated URL carries the
     * launch token in its query string, and echoing it verbatim parks a live
     * credential in terminal logs and scrollback. The token's shape is known,
     * so the redaction is a targeted mask, not an output filter.
     * @param chunk - raw output bytes from the child.
     */
    const scan = (chunk: Buffer): void => {
      const text = chunk.toString('utf8')
      process.stdout.write(text.replace(/([?&]token=)[A-Za-z0-9_-]+/gu, '$1[redacted]'))
      if (settled) return
      const match = URL_PATTERN.exec(text)
      if (match === null) return
      settled = true
      clearTimeout(timer)
      resolvePromise(match[0])
    }
    proc.stdout.on('data', scan)
    proc.stderr.on('data', scan)
    proc.on('exit', (code) => {
      child = undefined
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error(`the harness exited with code ${String(code)} before publishing a URL`))
    })
  })
}

/**
 * Read the saved zoom level. Stored by the zoom commands below; a fresh
 * install (or a corrupt value) starts at Electron's default 1.0.
 * @returns the persisted zoom factor, or 1 when none is stored.
 */
function savedZoomFactor(): number {
  const raw: string | undefined = shellPreferences()['zoom-factor']
  const value = raw === undefined ? undefined : Number(raw)
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 1
}

/**
 * Persist the zoom level for the next launch.
 * @param factor - the zoom factor to store.
 */
function saveZoomFactor(factor: number): void {
  writeShellPreference('zoom-factor', String(factor))
}

/**
 * Step the zoom by one increment, clamped, the persisted value with it.
 * @param direction - +1 zoom in, -1 zoom out, 0 reset.
 */
function adjustZoom(direction: number): void {
  if (window === undefined) return
  const min = 0.5
  const max = 2
  const base = direction === 0 ? 1 : window.webContents.getZoomFactor() + direction * 0.1
  const clamped = Math.min(max, Math.max(min, base))
  window.webContents.setZoomFactor(clamped)
  saveZoomFactor(clamped)
}

/**
 * Show the harness page in a window. External links open in the user's own
 * browser so the shell never becomes a general-purpose browser.
 * @param url - the authenticated local URL.
 */
function createWindow(url: string): void {
  const saved = savedWindowBounds()
  window = new BrowserWindow({
    width: saved?.bounds.width ?? 1280,
    height: saved?.bounds.height ?? 860,
    ...(saved === undefined ? {} : { x: saved.bounds.x, y: saved.bounds.y }),
    minWidth: 900,
    minHeight: 600,
    title: 'Xlaunch',
    backgroundColor: '#f4f0e8',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // An in-memory session. Every launch starts a new harness on a free port
    // with a new launch token, and its sign-in cookie is named after that
    // port, so a persisted store keeps one dead cookie per launch until the
    // startup bundle request outgrows the server's 16 KB header limit (431).
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      partition: 'xlaunch',
      zoomFactor: savedZoomFactor(),
    },
  })
  // Navigation surface (audit S3/A1+A2): the shell renders model-controlled
  // content, so the renderer must never be able to point this window at an
  // arbitrary URL or hand a non-http scheme to the OS. Same-origin (the
  // loopback harness URL this shell launched) navigates in-window; http(s)
  // elsewhere is handed to the OS browser via openExternal; every other
  // scheme (file:, smb:, custom app schemes) and every other origin is
  // dropped. This is the same policy the gateway desktop shell runs.
  const appOriginPrefix = 'http://127.0.0.1:'
  const externalHttp = (url: string): boolean => {
    try {
      const u = new URL(url)
      return (u.protocol === 'http:' || u.protocol === 'https:') && !url.startsWith(appOriginPrefix)
    } catch {
      return false
    }
  }
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    if (externalHttp(target)) void shell.openExternal(target)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(appOriginPrefix)) return
    event.preventDefault()
    if (externalHttp(url)) void shell.openExternal(url)
  })
  // Zoom persistence: the shell owns the accelerator space, so the zoom
  // commands live here. Cmd/Ctrl +/-/0 adjust the factor, clamped, and the
  // value survives relaunch. Pinch gestures route through zoom-changed too.
  window.webContents.on('zoom-changed' as never, (_event: unknown, direction: string) => {
    adjustZoom(direction === 'in' ? 1 : -1)
  })
  // The hiddenInset title bar overlays the macOS traffic lights onto the page
  // at the sidebar's leading edge. The shell owns those lights, so the shell
  // reserves their band: two CSS variables the sidebar consumes — the leading
  // inset for the expanded brand row, and a vertical drop that moves the
  // collapsed rail's toggle under them. A plain browser window sets neither,
  // and the sidebar keeps its own default spacing.
  if (process.platform === 'darwin') {
    void window.webContents.once('did-finish-load', () => {
      void window?.webContents.insertCSS(
        ':root { --xlaunch-titlebar-leading: 78px; --xlaunch-titlebar-rail-drop: 26px; }',
      )
    })
  }
  void window.loadURL(url)
  // Restore maximized on top of the saved bounds, then remember bounds at
  // close and at every move/resize settle (debounced).
  if (saved?.maximized === true) window.maximize()
  let boundsTimer: NodeJS.Timeout | undefined
  const rememberBounds = (): void => {
    if (boundsTimer !== undefined) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => { persistWindowBounds() }, 500)
  }
  for (const event of ['resize', 'move', 'maximize', 'unmaximize'] as const) {
    window.on(event, rememberBounds)
  }
  window.on('close', () => { persistWindowBounds() })
  window.on('closed', () => {
    window = undefined
  })
}

/** Stop the harness child, if one is still running. */
function stopHarness(): void {
  child?.kill()
  child = undefined
}

/**
 * Build the application menu. On macOS an app without a menu loses the
 * system shortcuts (copy/paste/select-all ride the edit menu), so the shell
 * ships a minimal one: app, edit, a View menu whose zoom items call the
 * persisting zoom helpers, and the standard window menu.
 */
function buildMenu(): void {
  const template = [
    { role: 'appMenu' as const },
    { role: 'editMenu' as const },
    {
      label: 'View',
      submenu: [
        { label: 'Zoom In', accelerator: 'CommandOrControl+=', click: () => { adjustZoom(1) } },
        { label: 'Zoom Out', accelerator: 'CommandOrControl+-', click: () => { adjustZoom(-1) } },
        { label: 'Actual Size', accelerator: 'CommandOrControl+0', click: () => { adjustZoom(0) } },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const },
      ],
    },
    { role: 'windowMenu' as const },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/**
 * The shell's own preferences: one JSON file under userData for values the
 * shell needs before any page exists (zoom, window bounds). Read-tolerant of
 * absence and corruption.
 * @returns the parsed preferences, or an empty record.
 */
function shellPreferences(): Record<string, string | undefined> {
  try {
    return JSON.parse(readFileSync(join(app.getPath('userData'), 'shell-preferences.json'), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

/**
 * Write one shell preference, preserving the others.
 * @param key - preference name.
 * @param value - preference value.
 */
function writeShellPreference(key: string, value: string): void {
  const all = shellPreferences()
  all[key] = value
  try {
    writeFileSync(join(app.getPath('userData'), 'shell-preferences.json'), JSON.stringify(all))
  } catch {
    /* preference only */
  }
}

// One instance: a second launch focuses the existing window instead of
// starting a second harness (which would double memory and split sessions).
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window === undefined) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
}

/**
 * Window bounds memory: restore on launch, persist on close (and debounce
 * mid-session moves). Stored under the shell preferences so a fresh install
 * still gets the default geometry.
 * @returns the saved bounds and maximized flag, or undefined.
 */
function savedWindowBounds(): { bounds: { x: number; y: number; width: number; height: number }; maximized: boolean } | undefined {
  try {
    const raw: string | undefined = shellPreferences()['window-bounds']
    if (raw === undefined) return undefined
    const parsed = JSON.parse(raw) as { bounds?: { x: number; y: number; width: number; height: number }; maximized?: boolean }
    if (parsed.bounds === undefined) return undefined
    const b = parsed.bounds
    if (![b.x, b.y, b.width, b.height].every(n => typeof n === 'number' && Number.isFinite(n))) return undefined
    return { bounds: b, maximized: parsed.maximized === true }
  } catch {
    return undefined
  }
}

/** Persist the window's current bounds (and maximized flag) if it exists. */
function persistWindowBounds(): void {
  if (window === undefined) return
  try {
    writeShellPreference('window-bounds', JSON.stringify({
      bounds: window.getNormalBounds(),
      maximized: window.isMaximized(),
    }))
  } catch {
    /* preference only */
  }
}

// The title bar follows the system theme so the traffic lights and the
// window background never disagree with the rest of the OS.
nativeTheme.themeSource = 'system'

app.on('window-all-closed', () => {
  app.quit()
})

// Quit guard: quitting with a turn in flight kills the harness child mid-run.
// The guard probes the page's data-app-busy attribute (the one first-party
// contract between web app and shell) and asks before interrupting live
// work. An idle app quits instantly, as before.
let quitting = false
app.on('before-quit', (event) => {
  if (quitting) return
  if (window === undefined || window.webContents.isLoading()) return
  event.preventDefault()
  void (async () => {
    if (await isAppBusy()) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        buttons: ['Quit', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        title: 'Xlaunch',
        message: 'A session is still running',
        detail: 'Quitting now interrupts live work in the running session.',
      })
      if (response !== 0) return
    }
    quitting = true
    app.quit()
  })()
})

app.on('before-quit', stopHarness)
// A plain SIGTERM or SIGINT ends the main process without before-quit, which
// would leave the harness running with no window; route both through quit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => { app.quit() })
}
app.on('will-quit', stopHarness)

app.on('activate', () => {
  if (window === undefined && BrowserWindow.getAllWindows().length === 0) app.relaunch()
})

app.whenReady().then(async () => {
  try {
    buildMenu()
    createWindow(await startHarness())
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox('Xlaunch could not start', detail)
    app.quit()
  }
}, (error: unknown) => {
  dialog.showErrorBox('Xlaunch could not start', String(error))
  app.quit()
})
