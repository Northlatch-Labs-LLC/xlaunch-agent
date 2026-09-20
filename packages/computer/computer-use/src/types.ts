/**
 * The Computer Use engine's Cordis event declaration, shared with type-only
 * consumers. Client-safe: nothing here reaches a Host-only symbol.
 *
 * @module @xlaunch/computer-use/types
 */

// Type-only: brings the module this file augments into a program that would
// not otherwise load it.
import type {} from '@xlaunch/cordis'

declare module '@xlaunch/cordis' {
  interface Events {
    /**
     * Computer Use was switched, or its tool was registered or withdrawn.
     * @mode emit
     */
    'computer-use/change'(): void
  }
}

export {}
