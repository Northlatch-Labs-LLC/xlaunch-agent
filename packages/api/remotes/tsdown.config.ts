import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-remotes',
  ['lib/types/index.js'],
  { hostPhase: true },
)
