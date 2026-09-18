/** Experimental-package publication and dependency constraints. */

import { describe, expect, it } from 'vitest'
import {
  checkXlaunchFamilyVersion,
  checkExperimentalDependencyIsolation,
  checkExperimentalManifest,
  expectedXlaunchPackageFiles,
  type WorkspaceManifest,
} from './check-workspace-constraints.ts'

const experimental: WorkspaceManifest = {
  dir: 'packages/experimental/prototype',
  manifest: { name: '@xlaunch/experimental-prototype', private: true },
}

describe('experimental workspace constraints', () => {
  it('requires the experimental package-name prefix', () => {
    expect(checkExperimentalManifest({
      ...experimental,
      manifest: { ...experimental.manifest, name: '@xlaunch/prototype' },
    })).toEqual([
      '@xlaunch/prototype: experimental package name must start with "@xlaunch/experimental-"',
    ])
  })

  it('requires private manifests without publication metadata', () => {
    expect(checkExperimentalManifest(experimental)).toEqual([])
    expect(checkExperimentalManifest({
      ...experimental,
      manifest: { ...experimental.manifest, private: false, publishConfig: { access: 'public' } },
    })).toEqual([
      '@xlaunch/experimental-prototype: experimental package must set "private": true',
      '@xlaunch/experimental-prototype: experimental package must omit publishConfig',
    ])
  })

  it.each(['dependencies', 'optionalDependencies', 'peerDependencies'] as const)(
    'rejects release %s on an experimental package',
    (section) => {
      expect(checkExperimentalDependencyIsolation([experimental, {
        dir: 'packages/core/consumer',
        manifest: {
          name: '@xlaunch/consumer',
          [section]: { '@xlaunch/experimental-prototype': 'workspace:^' },
        },
      }])).toEqual([
        `@xlaunch/consumer: ${section}.@xlaunch/experimental-prototype must not reference an experimental package`,
      ])
    },
  )

  it('allows development and experimental consumers but rejects a release member', () => {
    const manifests: WorkspaceManifest[] = [experimental, {
      dir: 'packages/core/test-only',
      manifest: {
        name: '@xlaunch/test-only',
        devDependencies: { '@xlaunch/experimental-prototype': 'workspace:^' },
      },
    }, {
      dir: 'packages/experimental/consumer',
      manifest: {
        name: '@xlaunch/experimental-consumer',
        dependencies: { '@xlaunch/experimental-prototype': 'workspace:^' },
      },
    }, {
      dir: 'apps/cli',
      manifest: {
        name: '@xlaunch/cli',
        dependencies: { '@xlaunch/experimental-prototype': 'workspace:^' },
      },
    }]

    expect(checkExperimentalDependencyIsolation(manifests)).toEqual([
      '@xlaunch/cli: dependencies.@xlaunch/experimental-prototype must not reference an experimental package',
    ])
  })
})

describe('xlaunch family version coherence', () => {
  it('rejects a package carrying a stale shared version', () => {
    expect(checkXlaunchFamilyVersion(
      { name: '@xlaunch/http-proxy', version: '0.1.2-alpha.5' },
      '0.1.2-rc.1',
    )).toBe('@xlaunch/http-proxy: package.json version must match root version 0.1.2-rc.1')
  })

  it('rejects the root-named CLI app on a stale shared version', () => {
    expect(checkXlaunchFamilyVersion(
      { name: '@xlaunch/cli', version: '0.1.2-alpha.5' },
      '0.1.2-rc.1',
    )).toBe('@xlaunch/cli: package.json version must match root version 0.1.2-rc.1')
  })

  it('accepts a manifest carrying the shared version', () => {
    expect(checkXlaunchFamilyVersion(
      { name: '@xlaunch/http-proxy', version: '0.1.2-rc.1' },
      '0.1.2-rc.1',
    )).toBeUndefined()
  })

  it('leaves other sequences to their own version lines', () => {
    expect(checkXlaunchFamilyVersion({ name: '@xlaunch/cordis', version: '4.0.1' }, '0.1.2-rc.1')).toBeUndefined()
    expect(checkXlaunchFamilyVersion(
      { name: '@xlaunch/node-addon-landlock-run', version: '0.1.1' },
      '0.1.2-rc.1',
    )).toBeUndefined()
    expect(checkXlaunchFamilyVersion({ version: '0.1.2-alpha.5' }, '0.1.2-rc.1')).toBeUndefined()
  })
})

describe('package payload constraints', () => {
  it('includes a declared profile patch without a package-name allowlist', () => {
    expect(expectedXlaunchPackageFiles({
      name: '@xlaunch/private-profile',
      xlaunch: { bundle: { patch: './cordis.patch.yml' } },
    })).toEqual([
      'lib/index.js',
      'cordis.patch.yml',
      'lib/types/**/*.d.ts',
    ])
  })
})
