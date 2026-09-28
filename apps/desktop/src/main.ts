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
import { existsSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, shell } from 'electron'

const here = dirname(fileURLToPath(import.meta.url))

/** How long to wait for the child to publish its URL before giving up. */
const BOOT_TIMEOUT_MS = 120_000

/** The authenticated local URL the harness prints once its server listens. */
const URL_PATTERN = /http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+/u

let child: ChildProcess | undefined
let window: BrowserWindow | undefined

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
     * Scan child output for the published URL and settle once.
     * @param chunk - raw output bytes from the child.
     */
    const scan = (chunk: Buffer): void => {
      const text = chunk.toString('utf8')
      process.stdout.write(text)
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
 * Show the harness page in a window. External links open in the user's own
 * browser so the shell never becomes a general-purpose browser.
 * @param url - the authenticated local URL.
 */
function createWindow(url: string): void {
  window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'Xlaunch',
    backgroundColor: '#f4f0e8',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // An in-memory session. Every launch starts a new harness on a free port
    // with a new launch token, and its sign-in cookie is named after that
    // port, so a persisted store keeps one dead cookie per launch until the
    // startup bundle request outgrows the server's 16 KB header limit (431).
    webPreferences: { contextIsolation: true, nodeIntegration: false, partition: 'xlaunch' },
  })
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    void shell.openExternal(target)
    return { action: 'deny' }
  })
  void window.loadURL(url)
  window.on('closed', () => {
    window = undefined
  })
}

/** Stop the harness child, if one is still running. */
function stopHarness(): void {
  child?.kill()
  child = undefined
}

app.on('window-all-closed', () => {
  app.quit()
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
