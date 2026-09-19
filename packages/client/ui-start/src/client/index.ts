/** Browser half of the Hero starting points and the sidebar navigation rows. */

import type { Context as ClientContext } from '@xlaunch/cordis'
import type {} from '@xlaunch/client-locale/client'
import type {} from '@xlaunch/client-ui-conversation/client'
import type {} from '@xlaunch/client-ui-renderer/client'
import type {} from '@xlaunch/client-ui-sidebar/client'
import type {} from '@xlaunch/client-ui-settings/client'
import type {} from '@xlaunch/client-ui-session/client'
import { CreditsAction, type CreditsActionInjected } from './CreditsAction.tsx'
import { SidebarSections, type SidebarSectionsInjected } from './SidebarSections.tsx'
import type { SkillsState } from './SkillsPanel.tsx'
import type { ArchiveRow } from './RailPanels.tsx'
import type { SessionId } from '@xlaunch/session/types'
import { SessionInspector, type SessionInspectorInjected } from './SessionInspector.tsx'
import { StartPoints } from './StartPoints.tsx'
import { GATEWAY_SETTINGS_NAMESPACE, portalUrlOf, type GatewaySection } from './portal.ts'
import { en, NS, zh, type StartPointsKey } from './locales.ts'

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Hero starting-point and sidebar navigation copy. */
    'start.points': StartPointsKey
  }
}

/** Required services for locale registration, slot contribution, and the live reads. */
export const inject = [
  'slots', 'locale', 'conversation', 'settingsScope', 'sessions', 'workspaces', 'remote', 'remote.skills',
]

/** Register the dictionaries, the Hero starting points, and the sidebar rows. */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-start: dictionaries')

  ctx.slots.inject(
    'conversation.hero.start',
    () => ctx.slots.register({
      name: 'conversation.hero.start',
      id: 'start-points',
      order: 10,
      locale: NS,
    }, StartPoints),
  )

  // The skill catalog is addressed by Session: `skills/list` resolves the cwd
  // and preset of one session and answers for THAT composition. With no
  // session open there is nothing to address, and the panel says so rather
  // than showing a deployment-wide list the agent would not actually see.
  const readSkills = async (sessionId: SessionId): Promise<SkillsState> => {
    const result = await ctx.remote.skills.list({ sessionId })
    if (!result.ok) {
      return { kind: 'failed', message: `${result.error.code}: ${result.error.message}` }
    }
    return { kind: 'ready', skills: result.value.skills }
  }

  // The archive set is registry-global and lives on the Workspace snapshot;
  // the session list supplies each row's label, and an archived id the list no
  // longer carries is dropped rather than shown as an unnamed row.
  const readArchive = (): readonly ArchiveRow[] => {
    const { byId } = ctx.sessions.list.getSnapshot()
    return ctx.workspaces.list.getSnapshot().archivedSessionIds.flatMap((id) => {
      const summary = byId[id]
      return summary === undefined ? [] : [{ id, title: summary.displayTitle }]
    })
  }

  const t = ctx.locale.bind(NS)
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'session-inspect',
    order: 20,
    locale: NS,
    label: () => t('view.inspect'),
    inject: (): SessionInspectorInjected => ({ readSkills }),
  }, SessionInspector))

  ctx.slots.inject(
    'sidebar.sections',
    () => ctx.slots.register({
      name: 'sidebar.sections',
      id: 'start-sections',
      order: 10,
      locale: NS,
      inject: (): SidebarSectionsInjected => ({
        readArchive,
        openSession: (id) => { ctx.sessions.open(id as SessionId) },
      }),
    }, SidebarSections),
  )

  // Adding funds happens in the Gateway's own portal; the harness takes no
  // payment. The address follows the Gateway the harness actually routes
  // through, read from its settings section rather than configured twice.
  const gateway = ctx.settingsScope.bind<GatewaySection>({
    namespace: GATEWAY_SETTINGS_NAMESPACE,
  })
  ctx.slots.inject(
    'sidebar.footer.action',
    () => ctx.slots.register({
      name: 'sidebar.footer.action',
      id: 'gateway-credits',
      order: 10,
      locale: NS,
      inject: (): CreditsActionInjected => ({
        portalUrl: portalUrlOf(gateway.getSnapshot().value?.baseURL),
      }),
    }, CreditsAction),
  )
}
