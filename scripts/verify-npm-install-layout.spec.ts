import { describe, expect, it } from 'vitest'
import type { NpmPackageLock, RegistryIndex } from './benchmark-npm-resolution.ts'
import {
  assertDualXlaunchInstallLayout,
  buildDualXlaunchRegistry,
} from './verify-npm-install-layout.ts'

function validLayout(): NpmPackageLock {
  return {
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { '@xlaunch/cli': '0.2.0', 'xlaunch-previous': 'npm:@xlaunch/cli@0.1.0' } },
      'node_modules/@xlaunch/cordis': { version: '4.0.1' },
      'node_modules/@xlaunch/cli': {
        version: '0.2.0',
        dependencies: { '@xlaunch/child': '^0.2.0' },
        peerDependencies: { '@xlaunch/cordis': '^4.0.1' },
      },
      'node_modules/@xlaunch/child': {
        version: '0.2.0',
        dependencies: { '@xlaunch/leaf': '^0.2.0' },
      },
      'node_modules/@xlaunch/leaf': { version: '0.2.0' },
      'node_modules/xlaunch-previous': {
        name: '@xlaunch/cli',
        version: '0.1.0',
        dependencies: { '@xlaunch/child': '^0.1.0' },
        peerDependencies: { '@xlaunch/cordis': '^4.0.1' },
      },
      'node_modules/xlaunch-previous/node_modules/@xlaunch/child': {
        version: '0.1.0',
        dependencies: { '@xlaunch/leaf': '^0.1.0' },
      },
      'node_modules/xlaunch-previous/node_modules/@xlaunch/leaf': { version: '0.1.0' },
    },
  }
}

describe('npm install layout verifier', () => {
  it('creates two incompatible versions of every XLAUNCH package', () => {
    const index: RegistryIndex = new Map([
      ['@xlaunch/cli', new Map([['0.1.1-rc.2', {
        name: '@xlaunch/cli',
        version: '0.1.1-rc.2',
        dependencies: { '@xlaunch/child': '^0.1.1-rc.2' },
        peerDependencies: { '@xlaunch/cordis': '^4.0.1' },
      }]])],
      ['@xlaunch/child', new Map([['0.1.1-rc.2', {
        name: '@xlaunch/child',
        version: '0.1.1-rc.2',
      }]])],
      ['@xlaunch/cordis', new Map([['4.0.1', {
        name: '@xlaunch/cordis',
        version: '4.0.1',
      }]])],
    ])

    const dual = buildDualXlaunchRegistry(index, '0.1.1-rc.2')

    expect([...dual.get('@xlaunch/cli')?.keys() ?? []]).toEqual(['0.1.0', '0.2.0'])
    expect(dual.get('@xlaunch/cli')?.get('0.1.0')).toMatchObject({
      version: '0.1.0',
      dependencies: { '@xlaunch/child': '^0.1.0' },
      peerDependencies: { '@xlaunch/cordis': '^4.0.1' },
    })
    expect(dual.get('@xlaunch/cli')?.get('0.2.0')).toMatchObject({
      version: '0.2.0',
      dependencies: { '@xlaunch/child': '^0.2.0' },
    })
    expect(dual.get('@xlaunch/cordis')).toBe(index.get('@xlaunch/cordis'))
  })

  it('accepts isolated XLAUNCH releases with one shared Cordis installation', () => {
    expect(assertDualXlaunchInstallLayout(validLayout())).toEqual({
      xlaunchPackagesPerVersion: 3,
      checkedXlaunchEdges: 4,
    })
  })

  it('rejects an internal edge that crosses release versions', () => {
    const layout = validLayout()
    const packages = { ...layout.packages }
    Reflect.deleteProperty(packages, 'node_modules/xlaunch-previous/node_modules/@xlaunch/leaf')

    expect(() => assertDualXlaunchInstallLayout({ ...layout, packages })).toThrow(
      'node_modules/xlaunch-previous/node_modules/@xlaunch/child: dependencies '
      + '@xlaunch/leaf resolves to node_modules/@xlaunch/leaf@0.2.0, expected 0.1.0',
    )
  })

  it('rejects a second Cordis installation', () => {
    const layout = validLayout()
    const packages = {
      ...layout.packages,
      'node_modules/xlaunch-previous/node_modules/@xlaunch/cordis': { version: '4.0.1' },
    }

    expect(() => assertDualXlaunchInstallLayout({ ...layout, packages })).toThrow(
      'expected one shared @xlaunch/cordis',
    )
  })
})
