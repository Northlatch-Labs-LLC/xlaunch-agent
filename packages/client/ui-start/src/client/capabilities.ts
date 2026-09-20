/**
 * The capabilities a starting point can open.
 *
 * Each entry names something the harness can already do and states the request
 * in the user's words. Choosing one opens a Session with that request waiting
 * in the composer — it is never submitted, so the user reads and edits it
 * before anything runs.
 *
 * @module @xlaunch/client-ui-start/capabilities
 */

import type { IconName } from './icons.tsx'

/** One starting point offered on the blank Hero. */
export interface Capability {
  /** Stable identity: the React key, the locale suffix, and the icon. */
  readonly id: IconName
  /** Request placed in the composer, unsent. */
  readonly request: string
}

/**
 * Starting points in display order: the everyday work first, then the controls
 * that make unattended work safe to leave running.
 */
export const CAPABILITIES: readonly Capability[] = [
  {
    id: 'ship',
    request: 'Read this repository, run the test suite, and fix what fails. Explain each change.',
  },
  {
    id: 'review',
    request: 'Review my uncommitted changes for correctness and security. List what you would change and why.',
  },
  {
    id: 'write',
    request: 'Write documentation for this project from the code itself, in the voice of the existing docs.',
  },
  {
    id: 'research',
    request: 'Research this subject on the web and report only what changed since the last time you looked.',
  },
  {
    id: 'skills',
    request: 'Show me the skills installed here, then write a new skill that captures how I want this work done.',
  },
  {
    id: 'schedule',
    request: 'Set this task up to run on a schedule, and tell me what it will do on each run before you start it.',
  },
  {
    id: 'jobs',
    request: 'Run this as a background job and report progress as it goes, without blocking me.',
  },
  {
    id: 'deliverables',
    request: 'List every file you have produced in this workspace and what each one is for.',
  },
  {
    id: 'swarm',
    request: 'This job is large. Split it across subagents, steer them, and report when the parts are done.',
  },
  {
    id: 'cost',
    request: 'Report the tokens this session has spent, broken down by what consumed them.',
  },
  {
    id: 'secrets',
    request: 'Show me which credentials this workspace can reach, and which ones a run would actually use.',
  },
  {
    id: 'deploy',
    request: 'Package this project and deploy it, then prove the deployment is serving the new version.',
  },
]
