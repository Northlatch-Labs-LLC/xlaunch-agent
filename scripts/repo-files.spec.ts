import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { uniqueRepoFiles } from './repo-files.ts'

/**
 * uniqueRepoFiles feeds every documentation gate. Its glob can hand it a path
 * that is a FILE used as a directory segment: fs.globSync's `**` follows a
 * symlink that points at a file and descends into it on Linux (Node 22.19),
 * yielding `x.md/x.md`. realpathSync then lstat's through a file and throws
 * ENOTDIR — which failed CI on main-release while every macOS run was green.
 * The walker must keep the real file and drop the phantom, not crash.
 */

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'xlaunch-repo-files-'))
  roots.push(root)
  mkdirSync(join(root, 'target'), { recursive: true })
  mkdirSync(join(root, 'link-dir'), { recursive: true })
  writeFileSync(join(root, 'target', 'doc.md'), '# real\n', 'utf8')
  symlinkSync(join('..', 'target', 'doc.md'), join(root, 'link-dir', 'doc.md'))
  return root
}

describe('uniqueRepoFiles', () => {
  it('keeps a symlinked file once and never reports its target twice', () => {
    const root = fixture()
    const files = uniqueRepoFiles(root, ['link-dir/doc.md', 'target/doc.md'], () => false)
    expect(files.map(f => f.abs)).toEqual([join(root, 'link-dir', 'doc.md')])
  })

  it('expands ** across a symlinked file without entering it (Node 22.19 fs.globSync bug)', () => {
    const root = fixture()
    // The form that crashed CI: a ** walk that reaches a file symlink.
    const files = uniqueRepoFiles(root, ['**/doc.md'], () => false)
    expect(files.map(f => f.abs)).toEqual([join(root, 'link-dir', 'doc.md')])
  })

  it('never enters node_modules or follows a symlinked directory cycle under **', () => {
    const root = fixture()
    mkdirSync(join(root, 'node_modules', 'pkg'), { recursive: true })
    writeFileSync(join(root, 'node_modules', 'pkg', 'doc.md'), '# ignored\n', 'utf8')
    mkdirSync(join(root, 'a'), { recursive: true })
    symlinkSync(join('..', 'a'), join(root, 'a', 'loop')) // cycle: a/loop -> a
    const files = uniqueRepoFiles(root, ['**/doc.md'], () => false)
    expect(files.map(f => f.abs)).toEqual([join(root, 'link-dir', 'doc.md')])
  })

  it('drops a glob match that treats a file as a directory instead of throwing ENOTDIR', () => {
    const root = fixture()
    // The Linux-shaped overshoot: the real match plus a descent INTO the file.
    const files = uniqueRepoFiles(root, ['link-dir/doc.md', 'link-dir/doc.md/doc.md'], () => false)
    expect(files.map(f => f.abs)).toEqual([join(root, 'link-dir', 'doc.md')])
  })
})
