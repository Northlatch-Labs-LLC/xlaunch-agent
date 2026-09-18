import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-workspace-controller',
  ['lib/types/index.js'],
  { hostPhase: true },
)
