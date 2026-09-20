/**
 * Client half of the capability management Remotes.
 *
 * There is no client-side model: the capabilities live on the host, and a
 * Settings page asks for their state when it needs it. Consumers inject the
 * Remote namespace and call it directly; this module carries the wire
 * vocabulary.
 *
 * @module @xlaunch/api-capabilities-controller/client
 */

export type {
  ComputerUseStatusValue,
  HookCommandValue,
  HookGroupValue,
  HooksStatusValue,
  McpServerStatusValue,
  McpServerValue,
  McpServersStatusValue,
  MemoryFileValue,
  MemoryFilesRequest,
  MemoryFilesValue,
  MemoryReadRequest,
  MemoryReadValue,
  MemoryWriteRequest,
  SubagentProvidersValue,
  UserCommandValue,
  UserCommandsStatusValue,
} from '../types.ts'
