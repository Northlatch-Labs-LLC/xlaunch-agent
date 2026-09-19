import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RemoteError } from '@xlaunch/typert-protocol'
import { resolveInsideWorkspace } from '../src/index.ts'

describe('resolveInsideWorkspace', () => {
  let base: string
  let workspace: string

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'xlaunch-files-')))
    workspace = join(base, 'workspace')
    await mkdir(join(workspace, 'src'), { recursive: true })
    await writeFile(join(workspace, 'src', 'inside.txt'), 'inside')
    await writeFile(join(base, 'secret.txt'), 'outside')
    // A link that lives inside the workspace and points out of it.
    await symlink(join(base, 'secret.txt'), join(workspace, 'escape.txt'))
    await symlink(base, join(workspace, 'escape-dir'))
    // A link that stays inside is ordinary and must keep working.
    await symlink(join(workspace, 'src'), join(workspace, 'alias'))
  })

  afterAll(async () => {
    await rm(base, { recursive: true, force: true })
  })

  const outside = async (path: string): Promise<void> => {
    const failure = await resolveInsideWorkspace(workspace, path).then(() => undefined, (error: unknown) => error)
    expect(failure).toBeInstanceOf(RemoteError)
    expect((failure as RemoteError).code).toBe('files/outside-workspace')
  }

  it('resolves the root and a file inside it', async () => {
    expect(await resolveInsideWorkspace(workspace, '')).toEqual({ root: workspace, target: workspace })
    expect((await resolveInsideWorkspace(workspace, 'src/inside.txt')).target).toBe(join(workspace, 'src', 'inside.txt'))
  })

  it('follows a link that stays inside the workspace', async () => {
    expect((await resolveInsideWorkspace(workspace, 'alias/inside.txt')).target).toBe(join(workspace, 'src', 'inside.txt'))
  })

  it('refuses a parent traversal', async () => {
    await outside('../secret.txt')
    await outside('src/../../secret.txt')
  })

  it('refuses an absolute path, even one inside the workspace', async () => {
    await outside(join(workspace, 'src', 'inside.txt'))
    await outside('/etc/hosts')
  })

  it('refuses a link inside the workspace that points out of it', async () => {
    await outside('escape.txt')
    await outside('escape-dir/secret.txt')
  })

  it('refuses a sibling directory that shares the workspace name as a prefix', async () => {
    await mkdir(join(base, 'workspace-other'))
    await writeFile(join(base, 'workspace-other', 'x.txt'), 'x')
    await outside('../workspace-other/x.txt')
  })

  it('reports a missing path as the filesystem does, not as an escape', async () => {
    await expect(resolveInsideWorkspace(workspace, 'src/nope.txt')).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
