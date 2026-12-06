/**
 * Client half of the arena Remote.
 *
 * There is no client-side model: the match lives on the host, and the
 * workbench asks for its snapshot when it needs one. Consumers inject
 * `remote.arena` and call it directly; this module carries the wire vocabulary.
 *
 * @module @xlaunch/api-arena-controller/client
 */

export type {
  ArenaEliminateRequest,
  ArenaJudgeRequest,
  ArenaRecordValue,
  ArenaStartRequest,
  ArenaStateValue,
} from '../types.ts'
