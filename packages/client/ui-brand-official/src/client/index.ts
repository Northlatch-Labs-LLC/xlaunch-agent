/** Official Xlaunch occupants for the generic browser-brand slots. */
import type { Context as ClientContext } from '@xlaunch/cordis'
import type {} from '@xlaunch/client-ui-renderer/client'
import type {} from '@xlaunch/client-ui-conversation/client'
import type {} from '@xlaunch/client-ui-sidebar/client'
import { OfficialBrandMark, OfficialBrandName, OfficialHeroMark, OfficialHeroName } from './Brand.tsx'

/** Required service: the UI slot registry. */
export const inject = ['slots']

/**
 * Fill the sidebar and hero brand slots as one declaration-aware registration
 * set, so every surface that asks for the mark gets the same artwork.
 *
 * Each surface takes the mark and the name as two pieces, never a lockup: the
 * sidebar and the hero both place the mark themselves, and a lockup dropped in
 * beside one would draw a second X.
 *
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, OfficialBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name' }, OfficialBrandName)
    }))
  ctx.slots.inject('conversation.hero.brand.mark', () =>
    ctx.slots.inject('conversation.hero.brand.name', function* () {
      yield ctx.slots.register({ name: 'conversation.hero.brand.mark' }, OfficialHeroMark)
      yield ctx.slots.register({ name: 'conversation.hero.brand.name' }, OfficialHeroName)
    }))
}
