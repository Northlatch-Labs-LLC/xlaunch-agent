/** Browser half of the Hero starting points and the sidebar navigation rows. */

import type { Context as ClientContext } from '@xlaunch/cordis'
// Type-only: the ctx.remote merge and the forwarded Host events `$on` accepts.
import type {} from '@xlaunch/api-remotes/client'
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
import type { AutomationRow, PluginRow, TaskRow, WorkReading } from './WorkPanels.tsx'
import type { SessionSummary } from '@xlaunch/api-session-controller/client'
import type { SessionId } from '@xlaunch/session/types'
// Type-only: these packages DECLARE the `tokenUsage` and `sessionStats` keys
// of SessionProjectionMap through module augmentation.
import type {} from '@xlaunch/token-meter/client'
import type {} from '@xlaunch/session-stats/types'
import { SessionInspector, type SessionInspectorInjected } from './SessionInspector.tsx'
import { McpServersSection, type McpServersSectionInjected } from './McpServersSection.tsx'
import {
  MCP_SERVERS_NS, McpServersSettingsController, type McpServersSettings, type McpStatusState,
} from './mcp-servers-controller.ts'
import { SkillsSection, type SkillsSectionInjected } from './SkillsSection.tsx'
import {
  SKILLS_NS, SkillsSettingsController, type CatalogState, type SkillsSettings,
} from './skills-settings-controller.ts'
import { StartPoints } from './StartPoints.tsx'
import { UsageSection, type UsageReading, type UsageRow, type UsageSectionInjected } from './UsageSection.tsx'
import { XLAUNCH_PORTAL_URL } from './portal.ts'
import { en, NS, zh, type StartPointsKey } from './locales.ts'

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Hero starting-point and sidebar navigation copy. */
    'start.points': StartPointsKey
  }
}

/** Required services for locale registration, slot contribution, and the live reads. */
export const inject = [
  'slots', 'locale', 'conversation', 'sessions', 'workspaces', 'remote', 'remote.skills',
  'remote.pluginInventory', 'settingsScope',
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

  // Cross-session readings come off the session list, which carries projected
  // values only for sessions the host has folded. The ones it has not are
  // counted, so the panel can say how much of the list it is looking at.
  const readAcross = <Row>(
    rowsOf: (summary: SessionSummary, id: string) => readonly Row[] | undefined,
  ): WorkReading<Row> => {
    const { ids, byId } = ctx.sessions.list.getSnapshot()
    const rows: Row[] = []
    let unread = 0
    let sessions = 0
    for (const id of ids) {
      const summary = byId[id]
      if (summary === undefined || summary.blank) continue
      sessions += 1
      const found = rowsOf(summary, id)
      if (found === undefined) unread += 1
      else rows.push(...found)
    }
    return { rows, unread, sessions }
  }
  const readTasks = (): WorkReading<TaskRow> => readAcross((summary, id) => {
    const values = summary.projectionValues
    if (values === undefined || !('todos' in values)) return undefined
    return (values.todos ?? [])
      .filter(todo => todo.status !== 'completed')
      .map(todo => ({ sessionId: id, sessionTitle: summary.displayTitle, content: todo.content, status: todo.status }))
  })
  const readAutomations = (): WorkReading<AutomationRow> => readAcross((summary, id) => {
    const values = summary.projectionValues
    if (values === undefined || !('schedule' in values)) return undefined
    return (values.schedule ?? []).map(record => ({
      id: `${id}:${record.id}`,
      sessionId: id,
      sessionTitle: summary.displayTitle,
      prompt: record.prompt,
      kind: record.kind === 'every' ? 'every' as const : 'once' as const,
      ...(record.kind === 'every' ? { everySeconds: record.everySeconds } : {}),
      scheduledAt: record.scheduledAt,
    }))
  })
  // Usage rides the same list. The host seeds every row with the projection
  // values its cache holds, so a session never opened here is still measured;
  // one the host holds no usage for is counted apart, never summed as zero.
  const readUsage = (): UsageReading => {
    const reading = readAcross<UsageRow>((summary, id) => {
      const usage = summary.projectionValues?.tokenUsage
      if (usage === undefined || usage === null) return undefined
      const stats = summary.projectionValues?.sessionStats
      return [{
        sessionId: id,
        title: summary.displayTitle,
        uncachedInputTokens: usage.uncachedInputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
        ...(stats === undefined || stats === null ? {} : { stats }),
      }]
    })
    return { rows: reading.rows, unmeasured: reading.unread, sessions: reading.sessions }
  }
  // uSES contract: the same reading is returned until the list publishes a
  // new snapshot, so the section re-renders on list changes and never between.
  let usageSource: unknown
  let usageReading: UsageReading | undefined
  const usage: UsageSectionInjected['hooks']['usage'] = {
    getSnapshot: () => {
      const source = ctx.sessions.list.getSnapshot()
      if (usageReading === undefined || source !== usageSource) {
        usageSource = source
        usageReading = readUsage()
      }
      return usageReading
    },
    subscribe: listener => ctx.sessions.list.subscribe(listener),
  }

  const loadPlugins = async (): Promise<readonly PluginRow[]> => {
    const result = await ctx.remote.pluginInventory.list()
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    return result.value.entries.map(entry => ({
      id: String(entry.entryId),
      moduleName: entry.moduleName,
      enabled: entry.enabled,
      phase: entry.fiberPhase,
    }))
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
        readTasks,
        readAutomations,
        loadPlugins,
        openSession: (id) => { ctx.sessions.open(id as SessionId) },
      }),
    }, SidebarSections),
  )

  // The management view of skills: the whole host-layer catalog for a chosen
  // project, not one Session's preset view, so it needs no open Session.
  const readCatalog = async (cwd: string | undefined): Promise<CatalogState> => {
    const result = await ctx.remote.skills.catalog(cwd === undefined ? {} : { cwd })
    if (!result.ok) return { kind: 'failed', message: `${result.error.code}: ${result.error.message}` }
    return { kind: 'ready', skills: result.value.skills, complete: result.value.complete }
  }
  const skillsSettings = new SkillsSettingsController({
    scope: ctx.settingsScope.bind<SkillsSettings>({ namespace: SKILLS_NS }),
    readProjects: () => ctx.workspaces.list.getSnapshot().items.map(item => ({ path: item.path, title: item.title })),
    subscribeProjects: listener => ctx.workspaces.list.subscribe(listener),
    readCatalog,
  })
  ctx.effect(() => () => { skillsSettings.dispose() }, 'ui-start: skills settings')
  // A skill folder edited on disk, or a provider mounted later, changes the
  // catalog without touching the settings section.
  ctx.effect(
    () => ctx.remote.$on('skills/change', () => { void skillsSettings.reload() }),
    'ui-start: skill catalog invalidations',
  )
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'skills',
    order: 40,
    label: () => t('skills.nav'),
    locale: NS,
    inject: (): SkillsSectionInjected => ({
      selectProject: (path) => { skillsSettings.selectProject(path) },
      reload: () => { void skillsSettings.reload() },
      addFolder: (dir) => { void skillsSettings.addFolder(dir) },
      removeFolder: (dir) => { void skillsSettings.removeFolder(dir) },
      hooks: { skillsSettings: skillsSettings.state },
    }),
  }, SkillsSection))

  // The capability Remotes are optional in a composition. A Remote namespace
  // is a service of its own, visible only to a context that injects it, so
  // the whole page mounts under that injection and is absent without it.
  ctx.inject(['remote.mcpServers'], (mcp) => {
    const readMcpStatus = async (): Promise<McpStatusState> => {
      const result = await mcp.remote.mcpServers.status()
      if (!result.ok) return { kind: 'failed', message: `${result.error.code}: ${result.error.message}` }
      return { kind: 'ready', servers: result.value.servers }
    }
    const mcpServers = new McpServersSettingsController({
      scope: mcp.settingsScope.bind<McpServersSettings>({ namespace: MCP_SERVERS_NS }),
      readStatus: readMcpStatus,
    })
    mcp.effect(() => () => { mcpServers.dispose() }, 'ui-start: MCP servers settings')
    mcp.effect(
      () => mcp.remote.$on('mcp-servers/change', () => { void mcpServers.reload() }),
      'ui-start: MCP server state invalidations',
    )
    mcp.slots.inject('settings.section', () => mcp.slots.register({
      name: 'settings.section',
      id: 'mcp-servers',
      order: 35,
      label: () => t('mcp.nav'),
      locale: NS,
      inject: (): McpServersSectionInjected => ({
        reload: () => { void mcpServers.reload() },
        add: (entry) => { void mcpServers.add(entry) },
        remove: (serverName) => { void mcpServers.remove(serverName) },
        hooks: { mcpServers: mcpServers.state },
      }),
    }, McpServersSection))
  })

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'usage',
    order: 90,
    label: () => t('usage.nav'),
    locale: NS,
    inject: (): UsageSectionInjected => ({
      openSession: (id) => { ctx.sessions.open(id as SessionId) },
      hooks: { usage },
    }),
  }, UsageSection))

  // Adding funds happens in the customer portal; the harness takes no payment.
  ctx.slots.inject(
    'sidebar.footer.action',
    () => ctx.slots.register({
      name: 'sidebar.footer.action',
      id: 'gateway-credits',
      order: 10,
      locale: NS,
      inject: (): CreditsActionInjected => ({
        portalUrl: XLAUNCH_PORTAL_URL,
      }),
    }, CreditsAction),
  )
}
