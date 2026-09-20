/**
 * Host owner of the `memory` Remote: the instruction files the agent loads at
 * the start of a session (`AGENTS.md`, `CLAUDE.md`, and their local overlays),
 * listed, read and written from Settings.
 *
 * This is not a general file API. The only paths it touches are the ones the
 * instruction loader itself would load for the chosen project, plus the
 * candidates in the project's own folder that do not exist yet, so a person
 * can create one. A read or write naming any other path is refused, and the
 * allowed set is recomputed on the Host for every request.
 *
 * @module @xlaunch/api-capabilities-controller/memory
 */

import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Context } from '@xlaunch/cordis'
import {
  DEFAULT_MAX_SOURCE_BYTES, discoverBaselineInstructionFiles, resolveDiscoveryConfig, userGlobalInstructionFile,
} from '@xlaunch/agent-instructions'
import type { WorkspaceId } from '@xlaunch/workspace/types'
// Type-only: pulls the workspace registry's Context merge (ctx.workspaceRegistry).
import type {} from '@xlaunch/workspace'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type {
  MemoryFileValue, MemoryFilesRequest, MemoryFilesValue, MemoryReadRequest, MemoryReadValue, MemoryWriteRequest,
} from './types.ts'

declare module '@xlaunch/typert-protocol' {
  /** Memory failures the Settings page can branch on. */
  interface RemoteErrorDetailsMap {
    /** The workspace id names no registered workspace, or no registry is composed. */
    'memory/workspace-not-found': Record<string, never>
    /** The path is not an instruction file of the chosen project. */
    'memory/not-an-instruction-file': Record<string, never>
    /** Nothing exists at the path. */
    'memory/not-found': Record<string, never>
    /** The file or the new content is larger than the loader would ever read. */
    'memory/too-large': Record<string, never>
  }
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the `memory` Remote namespace. */
    memoryController: MemoryController
  }
}

/**
 * Most bytes one instruction file may hold here: the loader's own per-file
 * source cap. A larger file is ignored by the agent, so writing one would
 * silently turn the file off.
 */
const MAX_FILE_BYTES = DEFAULT_MAX_SOURCE_BYTES

/** Whether an error is Node's "no such file or directory". */
function isMissing(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT'
}

/** Host service backing the generated `ctx.remote.memory` namespace. */
export class MemoryController extends TypertRemoteService {
  static inject = ['typert']

  /** @param ctx - Host context; the workspace registry is resolved per call. */
  constructor(ctx: Context) {
    super(ctx, 'memoryController', { namespace: 'memory' })
  }

  /**
   * List the instruction files of one project, or the user-global file alone.
   * @param request - the project's workspace, optional.
   * @returns the files in the order the agent gives them precedence, existing or not.
   */
  @Remote
  async files(request: MemoryFilesRequest): Promise<MemoryFilesValue> {
    return { files: await this.allowed(request.workspaceId), maxBytes: MAX_FILE_BYTES }
  }

  /**
   * Read one instruction file.
   * @param request - the project and the file's absolute path, as {@link files} listed it.
   * @returns the file's text.
   */
  @Remote
  async read(request: MemoryReadRequest): Promise<MemoryReadValue> {
    const file = await this.admit(request.workspaceId, request.path)
    if (!file.exists) throw new RemoteError('memory/not-found', 'this instruction file does not exist yet', {})
    if (file.bytes !== undefined && file.bytes > MAX_FILE_BYTES) {
      throw new RemoteError('memory/too-large', `the file is larger than ${MAX_FILE_BYTES} bytes, so the agent ignores it`, {})
    }
    try {
      return { path: file.path, content: await readFile(file.path, 'utf8') }
    } catch (error: unknown) {
      if (isMissing(error)) throw new RemoteError('memory/not-found', 'this instruction file does not exist', {})
      throw new RemoteError('gateway/internal', `the instruction file could not be read: ${String(error)}`, {})
    }
  }

  /**
   * Write one instruction file, creating it when absent. The write lands in a
   * sibling temporary file first and is renamed into place, so a reader never
   * sees half a file.
   * @param request - the project, the file's absolute path, and the new text.
   * @returns the file as it now stands.
   */
  @Remote
  async write(request: MemoryWriteRequest): Promise<MemoryFileValue> {
    const file = await this.admit(request.workspaceId, request.path)
    const bytes = Buffer.byteLength(request.content, 'utf8')
    if (bytes > MAX_FILE_BYTES) {
      throw new RemoteError('memory/too-large', `the text is ${bytes} bytes; the agent ignores a file over ${MAX_FILE_BYTES}`, {})
    }
    const temporary = `${file.path}.${process.pid}.${Date.now()}.tmp`
    try {
      await mkdir(dirname(file.path), { recursive: true })
      await writeFile(temporary, request.content, 'utf8')
      await rename(temporary, file.path)
    } catch (error: unknown) {
      throw new RemoteError('gateway/internal', `the instruction file could not be written: ${String(error)}`, {})
    }
    return { ...file, exists: true, bytes }
  }

  /** Resolve a request's path against the allowed set, by exact absolute path. */
  private async admit(workspaceId: string | undefined, path: string): Promise<MemoryFileValue> {
    const file = (await this.allowed(workspaceId)).find(candidate => candidate.path === path)
    if (file === undefined) {
      throw new RemoteError('memory/not-an-instruction-file', 'the path is not an instruction file of this project', {})
    }
    return file
  }

  /**
   * Every file a request may name: the user-global file, the files the loader
   * discovers for the project, and the project-folder candidates that do not
   * exist yet.
   */
  private async allowed(workspaceId: string | undefined): Promise<MemoryFileValue[]> {
    const discovery = resolveDiscoveryConfig({})
    const userGlobal = userGlobalInstructionFile(discovery.xlaunchHome)
    const files = new Map<string, MemoryFileValue>()
    const add = async (path: string, displayPath: string, scope: MemoryFileValue['scope']): Promise<void> => {
      if (files.has(path)) return
      try {
        const info = await stat(path)
        if (!info.isFile()) return
        files.set(path, { path, displayPath, scope, exists: true, bytes: info.size })
      } catch (error: unknown) {
        if (!isMissing(error)) {
          throw new RemoteError('gateway/internal', `the instruction file could not be inspected: ${String(error)}`, {})
        }
        files.set(path, { path, displayPath, scope, exists: false })
      }
    }

    await add(userGlobal.absolutePath, userGlobal.displayPath, 'user')
    if (workspaceId === undefined) return [...files.values()]

    const workspace = this.ctx.get('workspaceRegistry')?.get(workspaceId as WorkspaceId)
    if (workspace === undefined) {
      throw new RemoteError('memory/workspace-not-found', 'no registered workspace has this id', {})
    }
    for (const found of await discoverBaselineInstructionFiles({ cwd: workspace.path })) {
      await add(found.absolutePath, found.displayPath, found.absolutePath === userGlobal.absolutePath ? 'user' : 'project')
    }
    for (const name of [...discovery.instructionFileCandidates, ...discovery.localInstructionFileCandidates]) {
      await add(join(workspace.path, name), name, 'project')
    }
    return [...files.values()]
  }
}

export default MemoryController
