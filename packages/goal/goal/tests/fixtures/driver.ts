#!/usr/bin/env node
/** Snapshot-only Loader driver: boot the sdk profile and stream one fixture turn as canonical JSONL. */

import type { Context } from '@xlaunch/cordis'
import { installFailLoud, loadEnv, resolveConfigPath } from '@xlaunch/app-boot'
import { runFixtureTurn } from '@xlaunch/loader-smoke'
import type { SessionEvent } from '@xlaunch/session'
import { bootProductionProfile } from '../../../../test-support/loader-smoke/tests/fixtures/production-profile.ts'

const NAME = 'goal-test-driver'
const [configPath, ...taskParts] = process.argv.slice(2)
if (configPath === undefined || taskParts.length === 0 || taskParts.every(part => part.trim() === '')) {
  throw new Error(`${NAME}: expected <config-path> <task...>`)
}

const uninstallFailLoud = installFailLoud(NAME)
let ctx: Context | undefined
try {
  loadEnv(NAME)
  ctx = await bootProductionProfile({
    binName: NAME,
    profile: 'sdk',
    overlayPaths: [resolveConfigPath(configPath, undefined)],
  })
  const result = await runFixtureTurn(ctx, {
    task: taskParts.join(' '),
    onEvent: (sessionId: string, event: SessionEvent) => {
      process.stdout.write(`${JSON.stringify({ type: 'session_event', sessionId, event })}\n`)
    },
  })
  process.stdout.write(`${JSON.stringify(result)}\n`)
} catch (error: unknown) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await ctx?.fiber.dispose()
  uninstallFailLoud()
}
