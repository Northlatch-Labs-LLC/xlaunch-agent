/**
 * Wire vocabulary of the `files` Remote namespace.
 *
 * Every request names a workspace by id and a path relative to that
 * workspace's root. The browser never sends an absolute path: the host owns
 * the mapping from a workspace to a directory, so a request cannot address
 * anything the operator did not register.
 *
 * @module @xlaunch/api-files-controller/types
 */

/** Address of one directory inside a workspace. */
export interface FilesListRequest {
  /** The registered workspace to look inside. */
  readonly workspaceId: string
  /** Directory path relative to the workspace root; empty for the root itself. */
  readonly path: string
}

/** One entry of a directory listing. */
export interface FilesEntryValue {
  /** Entry name, without any directory part. */
  readonly name: string
  /** Path relative to the workspace root, with forward slashes. */
  readonly path: string
  /** What the entry is. A symlink reports what it points at. */
  readonly kind: 'file' | 'directory'
  /** Size in bytes; absent for a directory. */
  readonly size?: number
}

/** A directory listing, directories first, each group sorted by name. */
export interface FilesListValue {
  /** The listed directory, relative to the workspace root. */
  readonly path: string
  readonly entries: readonly FilesEntryValue[]
  /**
   * True when the directory held more entries than one listing returns. The
   * entries given are real; there are more that are not shown.
   */
  readonly truncated: boolean
}

/** Address of one file inside a workspace. */
export interface FilesReadRequest {
  readonly workspaceId: string
  /** File path relative to the workspace root. */
  readonly path: string
}

/** The content of one text file. */
export interface FilesReadValue {
  /** The file, relative to the workspace root. */
  readonly path: string
  /** UTF-8 text, at most the read ceiling. */
  readonly text: string
  /** The file's full size in bytes. */
  readonly size: number
  /** True when the file is larger than the read ceiling and `text` is its head. */
  readonly truncated: boolean
}
