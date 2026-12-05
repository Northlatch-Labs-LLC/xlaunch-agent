/**
 * Enforce the proprietary (UNLICENSED) declaration for repository-owned `@xlaunch/*`
 * npm packages — Xlaunch is proprietary software (LICENSE, commit 4b0e2bd);
 * vendored and native workspaces keep their upstream license families.
 * @module scripts/verify-xlaunch-package-licenses
 */

import { globSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const XLAUNCH_PACKAGE_NAME = /^@xlaunch\//
/** Workspace areas whose `@xlaunch/*` packages carry their own upstream license families. */
const SEPARATELY_LICENSED_AREAS = ['vendor/', 'native/']

/** Result of checking every XLAUNCH package reachable through the root workspace list. */
export interface XlaunchPackageLicenseReport {
  /** Number of XLAUNCH package manifests checked. */
  packageCount: number
  /** Repository-relative diagnostics for non-UNLICENSED declarations. */
  failures: string[]
}

function readManifest(root: string, file: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(resolve(root, file), 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`verify-xlaunch-package-licenses: ${file} must contain a JSON object.`)
  }
  return parsed as Record<string, unknown>
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry: unknown) => typeof entry === 'string')
}

function workspaceManifestPaths(root: string): string[] {
  const rootManifest = readManifest(root, 'package.json')
  const workspaces = rootManifest.workspaces
  if (!isStringArray(workspaces)) {
    throw new Error('verify-xlaunch-package-licenses: package.json workspaces must be a string array.')
  }

  const files = new Set(['package.json'])
  for (const pattern of workspaces) {
    for (const file of globSync(`${pattern}/package.json`, { cwd: root })) {
      files.add(file)
    }
  }
  return [...files].sort()
}

function printable(value: unknown): string {
  return value === undefined ? 'undefined' : JSON.stringify(value)
}

/**
 * Check every XLAUNCH npm package declared by the repository workspace.
 * @param root - absolute repository root containing the workspace package.json.
 * @returns the checked package count and every non-UNLICENSED declaration.
 */
export function inspectXlaunchPackageLicenses(root: string): XlaunchPackageLicenseReport {
  let packageCount = 0
  const failures: string[] = []

  for (const file of workspaceManifestPaths(root)) {
    const normalizedFile = file.split(sep).join('/')
    if (SEPARATELY_LICENSED_AREAS.some(area => normalizedFile.startsWith(area))) continue
    const manifest = readManifest(root, file)
    const name = manifest.name
    if (typeof name !== 'string' || !XLAUNCH_PACKAGE_NAME.test(name)) continue

    packageCount++
    if (manifest.license !== 'UNLICENSED') {
      failures.push(
        `${normalizedFile}: ${name} must declare "license": "UNLICENSED"; found ${printable(manifest.license)}.`,
      )
    }
  }

  return { packageCount, failures }
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const report = inspectXlaunchPackageLicenses(ROOT)
  if (report.failures.length > 0) {
    process.stderr.write('verify-xlaunch-package-licenses: non-UNLICENSED XLAUNCH package declarations found:\n')
    for (const failure of report.failures) process.stderr.write(`  ${failure}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(
      `verify-xlaunch-package-licenses: ${String(report.packageCount)} XLAUNCH package(s) checked; all declare UNLICENSED.\n`,
    )
  }
}
