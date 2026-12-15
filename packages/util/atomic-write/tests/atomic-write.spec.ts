import { lstat, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withFileLock, writeFileAtomic, buildWindowsOwnerOnlyAclArgs } from '../src/index.ts'

const state = vi.hoisted(() => ({
  failLockCreateWithEPERM: false,
  renameAttempts: 0,
  renameFailures: [] as string[],
  /** Durability-relevant calls, in the order the replacement makes them. */
  trace: [] as string[],
  /** Refuse to open the parent directory, as some mounts do. */
  failDirectoryOpen: false,
  /** Recorded Windows icacls invocations when platform is win32. */
  icaclsCalls: [] as string[][],
}))

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()
  return {
    ...actual,
    execFile: ((file: string, argsOrOpts?: unknown, optsOrCb?: unknown, maybeCb?: unknown) => {
      if (file === 'icacls') {
        const args = Array.isArray(argsOrOpts) ? argsOrOpts.map(String) : []
        state.icaclsCalls.push(args)
        const callback = (typeof argsOrOpts === 'function'
          ? argsOrOpts
          : typeof optsOrCb === 'function'
            ? optsOrCb
            : maybeCb) as ((err: Error | null, stdout: string, stderr: string) => void) | undefined
        callback?.(null, '', '')
        return {} as ReturnType<typeof actual.execFile>
      }
      return (actual.execFile as (...callArgs: unknown[]) => ReturnType<typeof actual.execFile>)(
        file, argsOrOpts, optsOrCb, maybeCb,
      )
    }) as typeof actual.execFile,
  }
})

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    rename: (async (...args: Parameters<typeof actual.rename>) => {
      state.renameAttempts += 1
      state.trace.push('rename')
      const code = state.renameFailures.shift()
      if (code !== undefined) {
        if (code === 'NO_CODE') throw new Error('injected rename failure without a code')
        throw Object.assign(new Error(`${code}: injected rename failure`), { code })
      }
      return actual.rename(...args)
    }),
    writeFile: (async (path: unknown, ...rest: never[]) => {
      if (state.failLockCreateWithEPERM && String(path).endsWith('.lock')) {
        state.failLockCreateWithEPERM = false
        throw Object.assign(new Error('EPERM: injected exclusive-create failure'), { code: 'EPERM' })
      }
      return (actual.writeFile as (path: unknown, ...args: never[]) => Promise<void>)(path, ...rest)
    }) as typeof actual.writeFile,
    // Record every flush: the order of these against the rename is the whole
    // guarantee, and nothing in the resulting file can show whether it held.
    open: (async (path: unknown, ...rest: never[]) => {
      const name = String(path)
      const temp = name.endsWith('.tmp')
      if (state.failDirectoryOpen && !temp) {
        throw Object.assign(new Error('EACCES: injected directory open failure'), { code: 'EACCES' })
      }
      const handle = await (actual.open as (path: unknown, ...args: never[]) => Promise<
        Awaited<ReturnType<typeof actual.open>>
      >)(path, ...rest)
      const sync = handle.sync.bind(handle)
      Object.defineProperty(handle, 'sync', {
        configurable: true,
        value: async () => {
          state.trace.push(temp ? 'flush-content' : 'flush-directory-entry')
          await sync()
        },
      })
      return handle
    }) as typeof actual.open,
  }
})

const scratchDirs: string[] = []

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  state.failLockCreateWithEPERM = false
  state.renameAttempts = 0
  state.renameFailures.length = 0
  state.trace.length = 0
  state.failDirectoryOpen = false
  state.icaclsCalls.length = 0
  await Promise.all(scratchDirs.splice(0).map(dir => rm(dir, {
    force: true,
    maxRetries: 10,
    recursive: true,
    retryDelay: 20,
  })))
})

async function scratch(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'xlaunch-atomic-write-'))
  scratchDirs.push(dir)
  return dir
}

/** Resolve once the lockfile exists, so contention is measured against a held lock. */
async function waitForLock(lockPath: string): Promise<void> {
  for (;;) {
    try {
      await stat(lockPath)
      return
    } catch {
      await new Promise(resolve => setTimeout(resolve, 5))
    }
  }
}

describe('writeFileAtomic', () => {
  it('flushes the content before the rename and the directory entry after it', async () => {
    const dir = await scratch()
    await writeFileAtomic(join(dir, 'settings.yaml'), 'value: 1\n', { mode: 0o600 })
    // A rename can reach the disk ahead of the content it commits, so the
    // content flush has to precede it; the entry flush follows the rename it
    // is committing. Out of this order the file can come back empty after a
    // crash, with nothing to say it ever held anything.
    // Windows has no directory-handle flush (syncDirectoryEntry returns
    // early), so the trace ends at the rename there.
    expect(state.trace).toEqual(process.platform === 'win32'
      ? ['flush-content', 'rename']
      : ['flush-content', 'rename', 'flush-directory-entry'])
    expect(await readFile(join(dir, 'settings.yaml'), 'utf8')).toBe('value: 1\n')
  })

  it('still commits when the parent directory cannot be flushed', async () => {
    const dir = await scratch()
    const file = join(dir, 'settings.yaml')
    await writeFileAtomic(file, 'value: 1\n', { mode: 0o600 })
    // A mount that refuses a directory handle costs the entry's flush, not the
    // write: the target holds one of the two complete states either way.
    state.failDirectoryOpen = true
    await writeFileAtomic(file, 'value: 2\n', { mode: 0o600 })
    expect(await readFile(file, 'utf8')).toBe('value: 2\n')
    expect(await readdir(dir)).toEqual(['settings.yaml'])
  })

  it('creates the file and its parents with exactly the stated mode', async () => {
    const dir = await scratch()
    const target = join(dir, 'nested', 'deep', 'doc.yaml')
    await writeFileAtomic(target, 'a: 1\n', { dirMode: 0o700, mode: 0o600 })
    expect(await readFile(target, 'utf8')).toBe('a: 1\n')
    if (process.platform !== 'win32') {
      expect((await stat(dirname(target))).mode & 0o777).toBe(0o700)
      expect((await stat(target)).mode & 0o777).toBe(0o600)
    }
  })

  it('replaces existing content and narrows a wider-permission file to the stated mode', async () => {
    const dir = await scratch()
    const target = join(dir, 'doc.yaml')
    await writeFile(target, 'old', { mode: 0o644 })
    await writeFileAtomic(target, 'new', { mode: 0o600 })
    expect(await readFile(target, 'utf8')).toBe('new')
    if (process.platform !== 'win32') expect((await stat(target)).mode & 0o777).toBe(0o600)
  })

  it('replaces a symlinked target itself without writing through to the referent', async () => {
    const dir = await scratch()
    const victim = join(dir, 'victim')
    await writeFile(victim, 'victim-content')
    const target = join(dir, 'doc.yaml')
    await symlink(victim, target)
    await writeFileAtomic(target, 'replaced', { mode: 0o600 })
    expect((await lstat(target)).isSymbolicLink()).toBe(false)
    expect(await readFile(target, 'utf8')).toBe('replaced')
    expect(await readFile(victim, 'utf8')).toBe('victim-content')
  })

  it('retries transient Windows rename interference and commits the replacement', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    vi.useFakeTimers()
    const dir = await scratch()
    const target = join(dir, 'document')
    await writeFile(target, 'old')
    state.renameFailures.push('EACCES', 'EBUSY', 'EPERM')

    const replacement = writeFileAtomic(target, 'new', { mode: 0o600 })
    await vi.waitFor(() => { expect(state.renameAttempts).toBeGreaterThan(0) })
    await vi.runAllTimersAsync()
    await replacement

    expect(state.renameAttempts).toBe(4)
    expect(await readFile(target, 'utf8')).toBe('new')
    expect((await readdir(dir)).filter(entry => entry.includes('.tmp'))).toEqual([])
  })

  it('leaves no temp sibling after bounded Windows rename retries expire', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    vi.useFakeTimers()
    const dir = await scratch()
    const target = join(dir, 'document')
    await writeFile(target, 'old')
    state.renameFailures.push(...Array.from({ length: 9 }, () => 'EPERM'))

    const replacement = writeFileAtomic(target, 'new', { mode: 0o600 })
    await vi.waitFor(() => { expect(state.renameAttempts).toBeGreaterThan(0) })
    await vi.runAllTimersAsync()
    await expect(replacement).rejects.toMatchObject({ code: 'EPERM' })

    expect(state.renameAttempts).toBe(9)
    expect(await readFile(target, 'utf8')).toBe('old')
    expect((await readdir(dir)).filter(entry => entry.includes('.tmp'))).toEqual([])
  })

  it('does not retry a Windows rename failure without a transient code', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const dir = await scratch()
    const target = join(dir, 'document')
    state.renameFailures.push('NO_CODE')

    await expect(writeFileAtomic(target, 'new', { mode: 0o600 })).rejects.toThrow(/without a code/)
    expect(state.renameAttempts).toBe(1)
    expect((await readdir(dir)).filter(entry => entry.includes('.tmp'))).toEqual([])
  })

  it('does not retry rename permission failures outside Windows', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('linux')
    const dir = await scratch()
    const target = join(dir, 'document')
    state.renameFailures.push('EPERM')

    await expect(writeFileAtomic(target, 'new', { mode: 0o600 })).rejects.toMatchObject({ code: 'EPERM' })
    expect(state.renameAttempts).toBe(1)
  })
})

describe('withFileLock', () => {
  it('retries EPERM only when the lock path currently exists', async () => {
    const dir = await scratch()
    const target = join(dir, 'document')
    const lockPath = `${target}.lock`
    await writeFile(lockPath, 'holder\n')
    const release = setTimeout(() => { void rm(lockPath, { force: true }) }, 50)
    state.failLockCreateWithEPERM = true
    let called = false

    try {
      await withFileLock(target, async () => { called = true })
    } finally {
      clearTimeout(release)
    }
    expect(called).toBe(true)
  })

  it('preserves EPERM when no lock path exists', async () => {
    const dir = await scratch()
    const operation = vi.fn(async () => {})
    state.failLockCreateWithEPERM = true

    await expect(withFileLock(join(dir, 'document'), operation)).rejects.toMatchObject({ code: 'EPERM' })
    expect(operation).not.toHaveBeenCalled()
  })

  it('rejects an invalid parent hierarchy before running the operation', async () => {
    const dir = await scratch()
    const parent = join(dir, 'not-a-directory')
    await writeFile(parent, 'occupied')
    let called = false

    await expect(withFileLock(join(parent, 'document'), async () => {
      called = true
    })).rejects.toThrow(/ENOENT|ENOTDIR|not a directory/i)
    expect(called).toBe(false)
  })

  it('waits for the caller-stated limit rather than the protocol default', async () => {
    // An operation whose work includes a network round trip legitimately holds
    // the lock far longer than the render-and-rename the default was sized
    // for. The limit is per call so one such operation cannot fail every other
    // writer of the same file, and a caller that states a short one still
    // fails fast.
    const dir = await scratch()
    const target = join(dir, 'document')
    let release = (): void => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    const holder = withFileLock(target, () => held)
    // The holder owns the lock once its lockfile exists; contending before
    // that would measure nothing.
    await waitForLock(`${target}.lock`)

    // Elapsed time is the assertion that distinguishes a honoured limit from
    // the ignored argument: without it the contender simply waits out the
    // protocol default and fails with the same message.
    const startedAt = Date.now()
    await expect(withFileLock(target, async () => 'impatient', { waitMs: 50 }))
      .rejects.toThrow(/timed out waiting for the writer lock/)
    expect(Date.now() - startedAt).toBeLessThan(1_000)

    const patient = withFileLock(target, async () => 'patient', { waitMs: 10_000 })
    release()
    await holder
    expect(await patient).toBe('patient')
  })

  it('builds owner-only Windows DACL icacls arguments without inherited ACEs', () => {
    expect(buildWindowsOwnerOnlyAclArgs('C:\\data\\settings.tmp', 'DOMAIN\\alice')).toEqual([
      'C:\\data\\settings.tmp',
      '/inheritance:r',
      '/grant:r',
      'DOMAIN\\alice:(F)',
      '*S-1-5-18:(F)',
    ])
  })

  it.skipIf(process.platform === 'win32')('preserves 0o600 permissions on POSIX atomic replacement', async () => {
    const dir = await scratch()
    const target = join(dir, 'secret.yaml')
    await writeFileAtomic(target, 'token: 1\n', { mode: 0o600, dirMode: 0o700 })
    const fileStats = await lstat(target)
    expect(fileStats.mode & 0o777).toBe(0o600)
    expect(await readFile(target, 'utf8')).toBe('token: 1\n')
    expect(state.icaclsCalls).toEqual([])
  })

  it('applies owner-only NTFS ACLs on Windows only when mode restricts group and other bits', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const dir = await scratch()
    await writeFileAtomic(join(dir, 'public.yaml'), 'ok: 1\n', { mode: 0o644 })
    expect(state.icaclsCalls).toEqual([])

    await writeFileAtomic(join(dir, 'private.yaml'), 'secret: 1\n', { mode: 0o600 })
    expect(state.icaclsCalls).toHaveLength(1)
    expect(state.icaclsCalls[0]).toEqual(expect.arrayContaining(['/inheritance:r', '/grant:r', '*S-1-5-18:(F)']))
  })
})
