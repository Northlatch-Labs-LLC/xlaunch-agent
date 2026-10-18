import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-arena-controller',
  ['lib/types/index.js'],
  { hostPhase: true },
)
