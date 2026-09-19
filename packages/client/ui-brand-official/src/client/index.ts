/** Official Xlaunch occupants for the generic browser-brand slots. */
import type { Context as ClientContext } from '@xlaunch/cordis'
import type {} from '@xlaunch/client-ui-renderer/client'
import type {} from '@xlaunch/client-ui-sidebar/client'
import { OfficialBrandMark, OfficialBrandName } from './Brand.tsx'

/** Required service: the UI slot registry. */
export const inject = ['slots']

/**
 * Fill the sidebar and hero brand slots as one declaration-aware registration
 * set, so every surface that asks for the mark gets the same artwork.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, OfficialBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name' }, OfficialBrandName)
    }))
}
