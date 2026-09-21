/**
 * POSIX `flock(2)` for the JSONL backend's session write lock, called in the C
 * library through Koffi.
 *
 * Koffi ships a prebuilt binary for every platform this backend runs on and is
 * already what the Windows face uses, so the lock needs no compiler on the
 * installing machine and no install script, which current npm does not run
 * unless the person allows it. The semantics are the kernel's own: the lock
 * belongs to the open file description and dies with it, on any process death.
 *
 * @module xlaunch-session-persistence-jsonl/posix
 */

import { constants } from 'node:os'

type Flock = (fd: number, operation: number) => number

/** `flock(2)` operations; the values are the same on Linux, macOS and the BSDs. */
const LOCK_EX = 2
const LOCK_NB = 4
const LOCK_UN = 8

/**
 * Where the C library lives, tried in order. glibc and musl name theirs
 * differently; macOS and the BSDs resolve their own through the loader.
 */
function libcCandidates(): string[] {
  if (process.platform === 'darwin') return ['libSystem.B.dylib', '/usr/lib/libSystem.B.dylib']
  if (process.platform === 'linux') {
    return ['libc.so.6', `libc.musl-${process.arch === 'x64' ? 'x86_64' : process.arch === 'arm64' ? 'aarch64' : process.arch}.so.1`, 'libc.so']
  }
  return ['libc.so.7', 'libc.so']
}

interface PosixBindings {
  flock: Flock
  errno: () => number
}

let bindings: PosixBindings | undefined

/** Load the one libc symbol lazily, so Windows processes never resolve it. */
async function posix(): Promise<PosixBindings> {
  if (bindings !== undefined) return bindings
  const koffi = (await import('koffi')).default
  const failures: string[] = []
  for (const name of libcCandidates()) {
    try {
      const libc = koffi.load(name)
      bindings = {
        flock: libc.func('int flock(int fd, int operation)') as Flock,
        errno: () => koffi.errno(),
      }
      return bindings
    } catch (error: unknown) {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`the C library's flock could not be loaded:\n${failures.join('\n')}`)
}

/** The symbolic name Node uses for an errno value, so callers match on `code` as with any fs error. */
function errnoName(value: number): string {
  for (const [name, number] of Object.entries(constants.errno)) {
    if (number === value) return name
  }
  return 'EIO'
}

/**
 * Take or release a `flock(2)` on an open descriptor without blocking.
 * @param fd - the open file descriptor.
 * @param operation - `exnb` for a non-blocking exclusive lock, `un` to unlock.
 * @throws an errno-shaped error; contention reports `EAGAIN` (or `EWOULDBLOCK`
 *   where the C library spells it so).
 */
export async function flockPosix(fd: number, operation: 'exnb' | 'un'): Promise<void> {
  const api = await posix()
  const result = api.flock(fd, operation === 'exnb' ? LOCK_EX | LOCK_NB : LOCK_UN)
  if (result === 0) return
  const value = api.errno()
  const code = errnoName(value)
  const error = new Error(`flock ${code}: fd ${String(fd)}`) as NodeJS.ErrnoException
  error.code = code
  error.errno = value
  error.syscall = 'flock'
  throw error
}
