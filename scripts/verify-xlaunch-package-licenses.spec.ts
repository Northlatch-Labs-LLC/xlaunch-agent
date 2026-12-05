import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectXlaunchPackageLicenses } from './verify-xlaunch-package-licenses.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function writeManifest(root: string, file: string, manifest: Record<string, unknown>): void {
  const path = join(root, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
}

function createWorkspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'xlaunch-package-licenses-'))
  roots.push(root)
  writeManifest(root, 'package.json', {
    name: '@xlaunch/root',
    license: 'UNLICENSED',
    workspaces: ['apps/*', 'packages/*/*', 'vendor/*'],
  })
  return root
}

describe('XLAUNCH package license gate', () => {
  it('checks every @xlaunch/* workspace manifest while ignoring vendored and native families', () => {
    const root = createWorkspace()
    writeManifest(root, 'apps/cli/package.json', { name: '@xlaunch/cli', license: 'UNLICENSED' })
    writeManifest(root, 'packages/core/agent/package.json', {
      name: '@xlaunch/agent',
      license: 'BSD-3-Clause',
    })
    writeManifest(root, 'vendor/cordis/package.json', {
      name: '@xlaunch/cordis',
      license: 'BSD-3-Clause',
    })
    writeManifest(root, 'packages/util/other/package.json', {
      name: '@other/util',
      license: 'BSD-3-Clause',
    })

    expect(inspectXlaunchPackageLicenses(root)).toEqual({
      packageCount: 3,
      failures: [
        'packages/core/agent/package.json: @xlaunch/agent must declare "license": "UNLICENSED"; found "BSD-3-Clause".',
      ],
    })
  })

  it('rejects a missing license declaration', () => {
    const root = createWorkspace()
    writeManifest(root, 'packages/core/agent/package.json', { name: '@xlaunch/agent' })

    expect(inspectXlaunchPackageLicenses(root).failures).toEqual([
      'packages/core/agent/package.json: @xlaunch/agent must declare "license": "UNLICENSED"; found undefined.',
    ])
  })
})
