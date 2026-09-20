import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-capabilities-controller',
  ['lib/types/index.js'],
  { hostPhase: true },
)
