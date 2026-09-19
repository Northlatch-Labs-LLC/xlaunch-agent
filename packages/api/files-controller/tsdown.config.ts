import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-files-controller',
  ['lib/types/index.js'],
  { hostPhase: true },
)
