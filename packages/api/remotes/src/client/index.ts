/** Platform-neutral assembly of generated Host Remote contributions. */

import type { Context } from '@xlaunch/cordis'
import agentPresetsRemote from '@xlaunch/agent-presets/remote'
import commandsRemote from '@xlaunch/commands/remote'
import settingsControllerRemote from '@xlaunch/api-settings-controller/remote'
import goalsRemote from '@xlaunch/goal/remote'
import llmRemote from '@xlaunch/llm/remote'
import dynamicRemote from '@xlaunch/cordis-host-runner/remote'
import pluginInventoryRemote from '@xlaunch/host-plugin-inventory/remote'
import messageFeedbackRemote from '@xlaunch/message-feedback/remote'
import fileUploadsRemote from '@xlaunch/client-file-upload/remote'
import sessionReferencesRemote from '@xlaunch/session-reference/remote'
import subagentsRemote from '@xlaunch/subagent/remote'
import sessionRemote from '@xlaunch/api-session-controller/remote'
import workspaceRemote from '@xlaunch/api-workspace-controller/remote'
import arenaRemote from '@xlaunch/api-arena-controller/remote'
import filesRemote from '@xlaunch/api-files-controller/remote'
import capabilitiesRemote from '@xlaunch/api-capabilities-controller/remote'
import mcpServersRemote from '@xlaunch/mcp-servers/remote'
import type { ClientRemote } from '@xlaunch/api-gateway/client'

export type { ClientRemote } from '@xlaunch/api-gateway/client'
export type { PluginInventorySnapshot } from '@xlaunch/host-plugin-inventory/types'
export type {} from '@xlaunch/agent-presets/remote'
export type {} from '@xlaunch/commands/remote'
export type {} from '@xlaunch/api-settings-controller/remote'
export type {} from '@xlaunch/goal/remote'
export type {} from '@xlaunch/llm/remote'
export type {} from '@xlaunch/host-plugin-inventory/remote'
export type {} from '@xlaunch/message-feedback/remote'
export type {} from '@xlaunch/client-file-upload/remote'
export type {} from '@xlaunch/session-reference/remote'
export type {} from '@xlaunch/subagent/remote'
export type * from '@xlaunch/subagent/client'
export type {} from '@xlaunch/api-session-controller/remote'
export type * from '@xlaunch/api-session-controller/types'
export type {} from '@xlaunch/api-workspace-controller/remote'
export type * from '@xlaunch/api-workspace-controller/types'
export type {} from '@xlaunch/api-arena-controller/remote'
export type {} from '@xlaunch/api-files-controller/remote'
export type {} from '@xlaunch/api-capabilities-controller/remote'
export type {} from '@xlaunch/api-capabilities-controller/types'
export type {} from '@xlaunch/mcp-servers/remote'
export type {} from '@xlaunch/mcp-servers/types'
export type { SessionJob as JobView } from '@xlaunch/api-session-controller/types'
// The forwarded-event allowlist's selection seat: without it in the consumer's
// compilation face `TypertRemoteEvent` is `never` and every `$on` call fails.
export type { ApiRemoteForwardedEvent } from '../types.ts'
// The owner packages' client-safe `./types` exports supply the `Events`
// signatures `$on` hands to a listener, so a consumer reads the very
// declaration the Host emits rather than a flattened restatement of it.
export type {} from '@xlaunch/commands/types'
export type {} from '@xlaunch/cordis-host-runner/types'
export type {} from '@xlaunch/credentials/types'
export type {} from '@xlaunch/llm/types'
export type {} from '@xlaunch/skill/types'
export type {} from '@xlaunch/agent-presets/types'
export type {} from '@xlaunch/settings/types'
export type {} from '@xlaunch/user-approval/types'
export type {} from '@xlaunch/user-questions/types'
export type {} from '@xlaunch/api-session-controller/types'

/**
 * The carrier's Client-facing types, re-exported so a business package names one
 * assembly package instead of both this facade and the Connection plugin. Type-only:
 * the carrier's runtime values stay behind their own module edge.
 */
export type {
  ConnectionHandle, ConnectionSinks, ContentBlock,
  MessageId,
  RpcId, RpcRequest, RpcResponse, RpcResult, SessionId,
  StreamChunk,
} from '@xlaunch/client-connection/client'
export type {} from '@xlaunch/api-gateway/client'
export type {} from '@xlaunch/cordis-host-runner/remote'

// The payload vocabulary of the selected namespaces, re-exported so a Client
// contribution can name what it sends and receives without importing a Host
// package: this assembly is the one place both planes legitimately meet.
export type {
  ApprovalRequestId,
  CordisHalfState,
  CordisDynamicPackageId,
  CordisDynamicPluginId,
  CordisDynamicPluginRunId,
  CordisDynamicRunMode,
  CordisInspectMethodManifest,
  CordisInspectPlatform,
  CordisInspectProviderManifest,
  CordisInspectProviderView,
  CordisInspectQueryRequest,
  CordisInspectQueryResolution,
  CordisInspectQueryResolved,
  CordisInspectRequestId,
  CordisInspectResolveAck,
  CordisRunDiagnostic,
  CordisRunStatus,
  DynamicCordisClientSource,
  DynamicCordisHostHalfResult,
  DynamicCordisInventoryRow,
  DynamicCordisInvokeResult,
  DynamicCordisPackage,
  DynamicCordisRequestResolved,
  DynamicCordisResolveAck,
  DynamicCordisRetracted,
  DynamicCordisRunRequest,
  DynamicCordisRunResolution,
  DynamicCordisRunAttempt,
  DynamicCordisRunResponse,
  DynamicCordisStopResponse,
  DynamicCordisUndefineReceipt,
  RequestRunOutcome,
} from '@xlaunch/cordis-host-runner/types'
// Credential state vocabulary for the credentials namespace (values never ride it).
export type { CredentialInfo } from '@xlaunch/credentials/types'
// Redacted namespace vocabulary for the settings namespace (secrets never ride
// it). It travels with its seam, whose `./types` the Client face already reads.
export type {
  SettingsDescribeValue, SettingsNamespaceView, SettingsPathOpView, SettingsSecretView,
} from '@xlaunch/settings/types'
// Provider registry and discovery vocabulary for the llm namespace.
export type {
  LlmConfigurableProvider, LlmDiscoveredModel,
  LlmModelDiscoveryRequest, LlmProviderInfo,
} from '@xlaunch/llm/types'
// Reference-discovery result vocabulary for the fileReferences and
// sessionReferenceResolver namespaces.
export type { FileReferenceCandidate } from '@xlaunch/file-reference/types'
export type { SessionReferenceMentionCandidate } from '@xlaunch/session-reference/types'

// The Remote failure vocabulary, re-exported so business packages keep naming
// this assembly alone. Types only: a value export would make spec imports load
// this module's owner /remote artifacts; specs take RemoteError from
// xlaunch-client-test-runtime instead.
export type {
  RemoteErrorCode, RemoteErrorDetailsMap, RemoteFailure, RemoteResult,
} from '@xlaunch/typert-protocol'
export type { RemoteHostFacts } from '@xlaunch/api-gateway/client'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Generated Remote namespaces selected by this Client assembly. */
    remote: ClientRemote
  }
}

/** Required service: the typed Client Remote contribution mount. */
export const inject = ['remote']

/**
 * Mount the Host capabilities explicitly selected for this Client assembly.
 * @param ctx - Client Cordis root carrying the typed API service.
 * @returns disposer after every selected Remote namespace is ready.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const disposers: Array<() => Promise<void>> = []
  try {
    for (const contribution of [
      agentPresetsRemote, commandsRemote, settingsControllerRemote, goalsRemote, llmRemote, dynamicRemote,
      pluginInventoryRemote, messageFeedbackRemote, fileUploadsRemote, sessionReferencesRemote,
      subagentsRemote, sessionRemote, workspaceRemote, arenaRemote, filesRemote, capabilitiesRemote, mcpServersRemote,
    ]) {
      disposers.push(await ctx.remote.$mount(contribution))
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) await dispose()
    throw error
  }
  // Unwound in reverse mount order, so a namespace never outlives one mounted
  // after it.
  return async () => {
    for (const dispose of disposers.reverse()) await dispose()
  }
}
