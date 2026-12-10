/**
 * A Koffi stand-in for the lease tests: every call goes to the real C library
 * except a `flock` the test asked to refuse, which returns -1 with the errno
 * the test named. The refusal is injected below posix.ts, so the tests cover
 * its errno mapping as well as lease.ts's handling of the result.
 */

import { constants } from 'node:os'

/** Which refusal the next `flock` call should report; each flag clears itself. */
export interface FlockRefusals {
  /** A non-contention kernel refusal (EACCES). */
  flock: boolean
  /** Contention, in the EWOULDBLOCK spelling. */
  flockBusy: boolean
}

/** The parts of a Koffi module this wrapper touches. */
interface KoffiLibrary {
  func: (...funcArgs: unknown[]) => unknown
}

/**
 * Wrap a real Koffi so the named refusals can be injected into `flock`.
 * @param real - the real Koffi default export.
 * @param refuse - the test's refusal flags, read at call time.
 * @returns a Koffi-shaped object for the module under test.
 */
export function refusingKoffi<T extends { load: (name: string) => unknown; errno: () => number }>(real: T, refuse: FlockRefusals): T {
  let injected: number | undefined
  return {
    ...real,
    load: (name: string) => {
      const library = real.load(name) as KoffiLibrary
      return {
        ...library,
        // Forward every argument form: koffi accepts a single prototype string
        // or a (convention, name, result, arguments) tuple. The flock refusal
        // only applies to the single-string POSIX prototype; the win32
        // semaphore declarations pass through untouched so their kernel calls
        // reach the real library with their full declaration.
        func: (...funcArgs: unknown[]) => {
          const prototype = String(funcArgs[0])
          const native = library.func(...funcArgs) as (...callArgs: unknown[]) => number
          if (funcArgs.length !== 1 || !prototype.includes('flock(')) return native
          return (...args: number[]) => {
            if (refuse.flock) {
              refuse.flock = false
              injected = constants.errno.EACCES
              return -1
            }
            if (refuse.flockBusy) {
              refuse.flockBusy = false
              injected = constants.errno.EWOULDBLOCK
              return -1
            }
            return native(...args)
          }
        },
      }
    },
    errno: () => {
      if (injected === undefined) return real.errno()
      const value = injected
      injected = undefined
      return value
    },
  }
}
