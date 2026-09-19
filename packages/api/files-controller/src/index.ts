/**
 * Host files Remote owner: the workbench's read-only door onto a workspace.
 *
 * The operator's panel shows the files a session works on. Two rules keep that
 * from becoming a general filesystem API:
 *
 * - A request names a registered workspace by id plus a relative path. The
 *   host resolves the directory; the browser never sends an absolute path.
 * - The resolved target is checked AFTER `realpath`, so a symlink inside a
 *   workspace cannot lead a read outside it.
 *
 * Reads and listings are bounded, and a bound that was hit is reported, so a
 * clipped result is never mistaken for the whole.
 *
 * @module @xlaunch/api-files-controller
 */

import { open, readdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { Context } from '@xlaunch/cordis'
import type { WorkspaceId } from '@xlaunch/workspace/types'
// Type-only: pulls the workspace registry's Context merge (ctx.workspaceRegistry).
import type {} from '@xlaunch/workspace'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type {
  FilesEntryValue, FilesListRequest, FilesListValue, FilesReadRequest, FilesReadValue,
} from './types.ts'

export type * from './types.ts'

declare module '@xlaunch/typert-protocol' {
  /** Files failures the workbench can branch on. */
  interface RemoteErrorDetailsMap {
    /** This deployment composes no workspace registry. */
    'files/unavailable': Record<string, never>
    /** The workspace id names no registered workspace. */
    'files/workspace-not-found': Record<string, never>
    /** The path leaves the workspace, or is not relative. */
    'files/outside-workspace': Record<string, never>
    /** Nothing exists at the path. */
    'files/not-found': Record<string, never>
    /** The path is a directory where a file was asked for, or the reverse. */
    'files/wrong-kind': Record<string, never>
    /** The file is not text. */
    'files/binary': Record<string, never>
  }
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the Session-independent `files` Remote namespace. */
    filesController: FilesController
  }
}

/** Most entries one listing returns; a larger directory reports `truncated`. */
const LIST_MAX_ENTRIES = 2_000
/** Most bytes one read returns; a larger file reports `truncated`. */
const READ_MAX_BYTES = 512 * 1024
/** Bytes inspected for a NUL when deciding whether a file is text. */
const BINARY_PROBE_BYTES = 8_192

/** Whether an error is Node's "no such file or directory". */
function isMissing(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT'
}

/**
 * Resolve a workspace-relative path to a real path, refusing anything that
 * ends up outside the workspace.
 *
 * Containment is decided on the real paths, after every `..` and symlink is
 * resolved: `a/../../x` and a link pointing out of the workspace both fail
 * here, where a check on the request string would let the link through.
 *
 * @param workspacePath - the workspace's directory.
 * @param path - the requested path, relative to that directory.
 * @returns the workspace root and the target, both after `realpath`.
 * @throws RemoteError `files/outside-workspace` when the path is absolute or leaves the workspace.
 * @throws the `realpath` error (ENOENT among them) when nothing is there.
 */
export async function resolveInsideWorkspace(
  workspacePath: string,
  path: string,
): Promise<{ root: string; target: string }> {
  if (isAbsolute(path)) {
    throw new RemoteError('files/outside-workspace', 'the path must be relative to the workspace', {})
  }
  const root = await realpath(workspacePath)
  const target = await realpath(resolve(root, path))
  if (target !== root && !target.startsWith(root + sep)) {
    throw new RemoteError('files/outside-workspace', 'the path leaves the workspace', {})
  }
  return { root, target }
}

/** Host service backing the generated `ctx.remote.files` namespace. */
export class FilesController extends TypertRemoteService {
  static inject = ['typert']

  /** @param ctx - Host context; the workspace registry is resolved per call. */
  constructor(ctx: Context) {
    super(ctx, 'filesController', { namespace: 'files' })
  }

  /**
   * Resolve a request to a real path inside its workspace.
   * @param workspaceId - the registered workspace.
   * @param path - the path relative to that workspace's root.
   * @returns the workspace root and the target, both after `realpath`.
   * @throws RemoteError when the workspace is unknown, the path escapes it, or nothing is there.
   */
  private async locate(workspaceId: string, path: string): Promise<{ root: string; target: string }> {
    const registry = this.ctx.get('workspaceRegistry')
    if (registry === undefined) {
      throw new RemoteError('files/unavailable', 'this deployment composes no workspace registry', {})
    }
    const workspace = registry.get(workspaceId as WorkspaceId)
    if (workspace === undefined) {
      throw new RemoteError('files/workspace-not-found', 'no registered workspace has this id', {})
    }
    try {
      return await resolveInsideWorkspace(workspace.path, path)
    } catch (error: unknown) {
      if (error instanceof RemoteError) throw error
      if (isMissing(error)) throw new RemoteError('files/not-found', 'nothing exists at this path', {})
      throw new RemoteError('gateway/internal', `path resolution failed: ${String(error)}`, {})
    }
  }

  /**
   * List one directory of a workspace.
   * @param request - the workspace and the directory inside it.
   * @returns the entries, directories first, and whether the listing was clipped.
   */
  @Remote('list')
  async list(request: FilesListRequest): Promise<FilesListValue> {
    const { root, target } = await this.locate(request.workspaceId, request.path)
    const info = await stat(target)
    if (!info.isDirectory()) throw new RemoteError('files/wrong-kind', 'the path is not a directory', {})

    const names = (await readdir(target)).sort((left, right) => left.localeCompare(right))
    const truncated = names.length > LIST_MAX_ENTRIES
    const entries: FilesEntryValue[] = []
    for (const name of names.slice(0, LIST_MAX_ENTRIES)) {
      const absolute = join(target, name)
      try {
        // `stat` follows links, so a link reports what it points at. A link
        // that dangles or points out of reach is left out of the listing.
        const entry = await stat(absolute)
        const path = relative(root, absolute).split(sep).join('/')
        if (entry.isDirectory()) entries.push({ name, path, kind: 'directory' })
        else if (entry.isFile()) entries.push({ name, path, kind: 'file', size: entry.size })
      } catch (error: unknown) {
        if (!isMissing(error)) throw new RemoteError('gateway/internal', `listing failed: ${String(error)}`, {})
      }
    }
    entries.sort((left, right) => (
      left.kind === right.kind ? left.name.localeCompare(right.name) : left.kind === 'directory' ? -1 : 1
    ))
    return { path: relative(root, target).split(sep).join('/'), entries, truncated }
  }

  /**
   * Read one text file of a workspace.
   * @param request - the workspace and the file inside it.
   * @returns the file's text, clipped at the read ceiling, and its full size.
   */
  @Remote('read')
  async read(request: FilesReadRequest): Promise<FilesReadValue> {
    const { root, target } = await this.locate(request.workspaceId, request.path)
    const info = await stat(target)
    if (!info.isFile()) throw new RemoteError('files/wrong-kind', 'the path is not a file', {})

    const handle = await open(target, 'r')
    try {
      const length = Math.min(info.size, READ_MAX_BYTES)
      const buffer = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buffer, 0, length, 0)
      const bytes = buffer.subarray(0, bytesRead)
      if (bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
        throw new RemoteError('files/binary', 'the file is not text', {})
      }
      return {
        path: relative(root, target).split(sep).join('/'),
        text: bytes.toString('utf8'),
        size: info.size,
        truncated: info.size > READ_MAX_BYTES,
      }
    } finally {
      await handle.close()
    }
  }
}

export default FilesController
