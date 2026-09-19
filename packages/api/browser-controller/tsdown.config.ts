import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@xlaunch/api-browser-controller',
  ['lib/types/index.js'],
  { hostPhase: true },
)
