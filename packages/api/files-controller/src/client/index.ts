/**
 * Client half of the files Remote.
 *
 * There is no client-side model: a workspace's files live on the host, and the
 * workbench asks for a listing or a file when it needs one. Consumers inject
 * `remote.files` and call it directly; this module carries the wire vocabulary.
 *
 * @module @xlaunch/api-files-controller/client
 */

export type {
  FilesEntryValue,
  FilesListRequest,
  FilesListValue,
  FilesReadRequest,
  FilesReadValue,
} from '../types.ts'
