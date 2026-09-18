/**
 * TypeScript client SDK for the Xlaunch runtime: spawn the
 * same-version `xlaunch --profile sdk` runtime as a subprocess and drive agent
 * turns over stdio JSON-RPC. `Xlaunch` is the high-level run API;
 * `HarnessClient` is the lower-level protocol client. A pure library — it
 * registers nothing on a Cordis context; named profiles and ordered patch
 * files customize the runtime process it spawns.
 *
 * @module @xlaunch/sdk-client
 */

export { Xlaunch, HarnessSession } from './api.ts'
export type { RunOptions } from './api.ts'
export {
  HarnessClient,
  RequestTimeoutError,
  SdkProtocolError,
  TransportClosedError,
} from './client.ts'
export type { NotificationSubscription } from './client.ts'
export { JsonRpcResponseError } from '@xlaunch/sdk-protocol'
export type {
  ContentBlock,
  SdkPromptContentBlock,
  XlaunchOptions,
  HarnessClientOptions,
  HarnessNotification,
  NotificationFilter,
  RunResult,
} from './types.ts'
