import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-session-controller',
  ['lib/types/index.js'],
  { hostPhase: true },
)
