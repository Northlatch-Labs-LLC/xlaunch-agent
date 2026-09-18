import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/session-log-export',
  ['lib/types/index.js'],
  { hostPhase: true },
)
