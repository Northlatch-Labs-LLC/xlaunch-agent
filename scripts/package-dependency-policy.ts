/** Explicit exceptions and Host packages for the published dependency policy. */

/** Packages treated as Client/Host packages without declaring `xlaunch.client`. */
const CLIENT_FACE_INCLUDE: readonly string[] = []

/** Packages exempted from automatic Client/Host treatment despite declaring `xlaunch.client`. */
const CLIENT_FACE_EXCLUDE: readonly string[] = [
  '@xlaunch/api-session-controller',
  '@xlaunch/api-workspace-controller',
]

/** Host-only packages whose peer relays are deliberately flattened. */
const HOST_DEPENDENCY_PACKAGES: readonly string[] = [
  '@xlaunch/llm',
  '@xlaunch/session',
]

/** Development-only package relationships not represented by source imports. */
const CONFIGURATION_ONLY_DEV_DEPENDENCIES = {
  '@xlaunch/client-locale': ['@xlaunch/api-remotes'],
  '@xlaunch/client-ui-conversation': [
    '@xlaunch/api-remotes',
    '@xlaunch/client-ui-workspace',
  ],
  '@xlaunch/client-ui-model-selection': ['@xlaunch/client-ui-input-trigger'],
  '@xlaunch/client-ui-sidebar': ['@xlaunch/client-ui-workspace'],
  '@xlaunch/client-ui-subagent': ['@xlaunch/client-ui-input-trigger'],
  '@xlaunch/client-ui-theme': ['@xlaunch/api-remotes'],
  '@xlaunch/client-ui-tool': ['@xlaunch/api-remotes'],
} as const satisfies Readonly<Record<string, readonly string[]>>

/** Workspace packages whose complete runtime surface is safe across duplicate installations. */
const DUPLICATE_SAFE_PACKAGES: readonly string[] = [
  '@xlaunch/brand',
  '@xlaunch/typert-protocol',
  '@xlaunch/util-crypto',
  '@xlaunch/util-values',
]

/**
 * Runtime exports whose values remain valid when npm installs another package copy.
 * New entries are forbidden by default. Automated agents must not add an
 * exception; every addition requires explicit human review and a dedicated,
 * prominent heading in the pull request description.
 */
const SAFE_HOST_DEPENDENCY_EXPORTS = {
  '@xlaunch/credentials': ['credentialKey'],
  '@xlaunch/deque': ['Deque'],
  '@xlaunch/llm': ['callConfigEquals'],
  '@xlaunch/session-format': ['sessionFormatLogFilename'],
  '@xlaunch/timeout': ['MAX_TIMER_DELAY_MS'],
  '@xlaunch/schemastery': ['default'],
} as const satisfies HostDependencyExports

/** Runtime exports that require every consumer to resolve the provider's shared peer instance. */
const PEER_REQUIRED_HOST_EXPORTS = {
  '@xlaunch/scope': ['carrierKeyOf', 'scopeOf', 'scopeTarget'],
  '@xlaunch/session': ['SESSION_FORMAT_VERSION'],
  '@xlaunch/session-persistence': ['SessionPersistenceNotFoundError'],
} as const satisfies HostDependencyExports

/** Exact import specifier to reviewed runtime exports. */
type HostDependencyExports = Readonly<Record<string, readonly string[]>>

/** Complete configurable input to package dependency classification. */
export interface PackageDependencyPolicy {
  readonly clientFaceInclude: readonly string[]
  readonly clientFaceExclude: readonly string[]
  readonly hostPackages: readonly string[]
  readonly configurationOnlyDevDependencies: Readonly<Record<string, readonly string[]>>
  readonly duplicateSafePackages?: readonly string[]
  readonly safeHostDependencyExports: HostDependencyExports
  readonly peerRequiredHostExports: HostDependencyExports
}

/** Repository dependency policy consumed by verification and benchmarking. */
export const PACKAGE_DEPENDENCY_POLICY: PackageDependencyPolicy = {
  clientFaceInclude: CLIENT_FACE_INCLUDE,
  clientFaceExclude: CLIENT_FACE_EXCLUDE,
  hostPackages: HOST_DEPENDENCY_PACKAGES,
  configurationOnlyDevDependencies: CONFIGURATION_ONLY_DEV_DEPENDENCIES,
  duplicateSafePackages: DUPLICATE_SAFE_PACKAGES,
  safeHostDependencyExports: SAFE_HOST_DEPENDENCY_EXPORTS,
  peerRequiredHostExports: PEER_REQUIRED_HOST_EXPORTS,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether a package manifest declares a dynamically loaded Client entry. */
export function hasClientDeclaration(xlaunchField: unknown): boolean {
  return isRecord(xlaunchField) && Object.hasOwn(xlaunchField, 'client')
}

/** Whether the repository policy flattens one package's non-Cordis peers. */
export function usesFlattenedPackageDependencies(
  manifestPath: string,
  packageName: string,
  xlaunchField: unknown,
  policy: PackageDependencyPolicy = PACKAGE_DEPENDENCY_POLICY,
): boolean {
  if (!manifestPath.startsWith('packages/') || manifestPath.startsWith('packages/experimental/')) return false
  if (policy.hostPackages.includes(packageName)) return true
  if (manifestPath.startsWith('packages/client/')) return true
  const included = hasClientDeclaration(xlaunchField) || policy.clientFaceInclude.includes(packageName)
  return included && !policy.clientFaceExclude.includes(packageName)
}
