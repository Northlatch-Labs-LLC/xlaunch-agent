import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_XLAUNCH_HOME_DISPLAY,
  XLAUNCH_HOME_DIR_NAME,
  canonicalizeWatchPath,
  defaultXlaunchHome,
  xlaunchHomeDisplay,
  xlaunchHomePath,
  expandHomePath,
  resolveXlaunchHome,
} from '@xlaunch/home-paths'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('xlaunch path helpers', () => {
  it('owns the shared default XLAUNCH home directory name', () => {
    expect(XLAUNCH_HOME_DIR_NAME).toBe('.xlaunch')
    expect(DEFAULT_XLAUNCH_HOME_DISPLAY).toBe('~/.xlaunch')
    expect(defaultXlaunchHome()).toBe(join(homedir(), '.xlaunch'))
  })

  it('expands tilde paths without changing non-tilde paths', () => {
    expect(expandHomePath('~')).toBe(homedir())
    expect(expandHomePath('~/.xlaunch')).toBe(join(homedir(), '.xlaunch'))
    expect(expandHomePath('~\\.xlaunch')).toBe(join(homedir(), '.xlaunch'))
    expect(expandHomePath('/tmp/.xlaunch')).toBe('/tmp/.xlaunch')
    expect(expandHomePath('~other/.xlaunch')).toBe('~other/.xlaunch')
  })

  it('resolves explicit path before XLAUNCH_HOME and the default', () => {
    const envHome = join(homedir(), 'env-xlaunch')

    expect(resolveXlaunchHome('/tmp/explicit-xlaunch', { XLAUNCH_HOME: '~/env-xlaunch' })).toBe(resolve('/tmp/explicit-xlaunch'))
    expect(resolveXlaunchHome(undefined, { XLAUNCH_HOME: '~/env-xlaunch' })).toBe(envHome)
    expect(resolveXlaunchHome(undefined, {})).toBe(defaultXlaunchHome())
  })

  it('treats an empty or whitespace-only XLAUNCH_HOME as unset', () => {
    expect(resolveXlaunchHome(undefined, { XLAUNCH_HOME: '' })).toBe(defaultXlaunchHome())
    expect(resolveXlaunchHome(undefined, { XLAUNCH_HOME: '   ' })).toBe(defaultXlaunchHome())
  })

  it('joins child segments onto the resolved XLAUNCH_HOME', () => {
    vi.stubEnv('XLAUNCH_HOME', '~/env-xlaunch')
    expect(xlaunchHomePath()).toBe(join(homedir(), 'env-xlaunch'))
    expect(xlaunchHomePath('storages', 'cache')).toBe(join(homedir(), 'env-xlaunch', 'storages', 'cache'))
  })

  it('labels a resolved home by whether it is the default root', () => {
    expect(xlaunchHomeDisplay(resolve(defaultXlaunchHome()))).toBe('~/.xlaunch')
    expect(xlaunchHomeDisplay('/some/other/root')).toBe('$XLAUNCH_HOME')
  })

  it('canonicalizes a watcher ancestor while preserving a missing suffix', async () => {
    const root = await mkdtemp(join(tmpdir(), 'xlaunch-watch-path-'))
    const target = join(root, 'target')
    const alias = join(root, 'alias')
    try {
      await mkdir(target)
      await symlink(target, alias, process.platform === 'win32' ? 'junction' : 'dir')
      await expect(canonicalizeWatchPath(join(alias, 'later', 'config.yml'))).resolves.toBe(
        join(await realpath(target), 'later', 'config.yml'),
      )
      const file = join(root, 'file')
      await writeFile(file, 'not a directory')
      await expect(canonicalizeWatchPath(join(file, 'child'))).rejects.toMatchObject({ code: 'ENOTDIR' })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
