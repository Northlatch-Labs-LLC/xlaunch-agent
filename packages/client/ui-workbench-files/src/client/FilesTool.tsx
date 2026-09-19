/**
 * The Files tool: the session's workspace as a tree, and one file's text.
 *
 * The tree is lazy — a directory is listed when it is opened — so a large
 * repository costs one request per folder the operator actually looks in. A
 * click on a file in the transcript arrives as a workbench focus request; the
 * tool turns the transcript's path into a workspace-relative one and shows it.
 *
 * Read-only on purpose. Editing belongs to the agent and to the operator's own
 * editor, which the workbench opens beside this.
 *
 * @module @xlaunch/client-ui-workbench-files/FilesTool
 */

import { useCallback, useEffect, useState } from 'react'
import type { FilesEntryValue, FilesListValue, FilesReadValue } from '@xlaunch/api-files-controller/types'
import {
  DocumentFileIcon, fileSizeText, IconChevronDownOutline14, IconChevronRightOutline14,
  IconFolderClose16, IconFolderOpen16, IconRefreshOutline14,
} from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { WorkbenchFocus } from '@xlaunch/client-ui-workbench/client'
import type { ObservableSnapshot } from '@xlaunch/client-store'
import css from './FilesTool.module.css'

/** What the registration supplies to the tool. */
export interface FilesToolInjected {
  hooks: { workbenchFocus: ObservableSnapshot<WorkbenchFocus | undefined> }
  /** List one directory of a workspace. */
  list: (workspaceId: string, path: string) => Promise<FilesListValue>
  /** Read one text file of a workspace. */
  read: (workspaceId: string, path: string) => Promise<FilesReadValue>
  /** Hand a workspace path to the operator's desktop (their editor or file manager). */
  openExternally: (absolutePath: string) => Promise<void>
}

/** Props composed for this workbench tool. */
export type FilesToolProps =
  PropsRuntime<'workbench.tool'>
  & InjectFace<FilesToolInjected>
  & PropsLocale<'workbench.files'>

/** One listed directory, or why it could not be listed. */
type Listing =
  | { state: 'loading' }
  | { state: 'ready'; value: FilesListValue }
  | { state: 'failed'; message: string }

/** The file on show, or why it could not be shown. */
type Viewing =
  | { state: 'loading'; path: string }
  | { state: 'ready'; value: FilesReadValue }
  | { state: 'failed'; path: string; message: string }

/** Turn a thrown value into the text the operator sees. */
function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * Express a transcript path relative to a workspace root.
 * @param root - the workspace's canonical directory.
 * @param path - the path as the transcript gave it.
 * @returns the workspace-relative path, or undefined when an absolute path lies outside the root.
 */
export function relativeToWorkspace(root: string, path: string): string | undefined {
  const normalized = path.replaceAll('\\', '/')
  const base = root.replaceAll('\\', '/').replace(/\/+$/, '')
  const absolute = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)
  if (!absolute) return normalized.replace(/^\.\//, '')
  if (normalized === base) return ''
  return normalized.startsWith(`${base}/`) ? normalized.slice(base.length + 1) : undefined
}

/** Every ancestor directory of a relative file path, shallowest first. */
function ancestorsOf(path: string): string[] {
  const parts = path.split('/').slice(0, -1)
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}

/**
 * Render the Files tool.
 * @param props - the session, the workspace directory, the file actions and the locale seat.
 * @returns the tool.
 */
export function FilesTool({
  sessionId, useWorkspaces, useWorkbenchFocus, list, read, openExternally, t,
}: FilesToolProps) {
  const workspace = useWorkspaces(snapshot => (sessionId === undefined
    ? undefined
    : snapshot.items.find(item => item.sessionIds.includes(sessionId))))
  const focus = useWorkbenchFocus(value => value)
  const workspaceId = workspace?.workspaceId
  const root = workspace?.path

  const [listings, setListings] = useState<Readonly<Record<string, Listing>>>({})
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(['']))
  const [viewing, setViewing] = useState<Viewing | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)

  const loadDirectory = useCallback(async (path: string) => {
    if (workspaceId === undefined) return
    setListings(current => ({ ...current, [path]: { state: 'loading' } }))
    try {
      const value = await list(workspaceId, path)
      setListings(current => ({ ...current, [path]: { state: 'ready', value } }))
    } catch (cause: unknown) {
      setListings(current => ({ ...current, [path]: { state: 'failed', message: messageOf(cause) } }))
    }
  }, [workspaceId, list])

  const showFile = useCallback(async (path: string) => {
    if (workspaceId === undefined) return
    setNotice(undefined)
    setViewing({ state: 'loading', path })
    try {
      setViewing({ state: 'ready', value: await read(workspaceId, path) })
    } catch (cause: unknown) {
      setViewing({ state: 'failed', path, message: messageOf(cause) })
    }
  }, [workspaceId, read])

  // A different workspace is a different tree: start again from its root.
  useEffect(() => {
    setListings({})
    setExpanded(new Set(['']))
    setViewing(undefined)
    setNotice(undefined)
    if (workspaceId !== undefined) void loadDirectory('')
  }, [workspaceId, loadDirectory])

  // A focus request from the transcript: open the file and reveal it in the tree.
  useEffect(() => {
    if (focus === undefined || focus.kind !== 'file' || root === undefined) return
    if (sessionId === undefined || focus.sessionId !== String(sessionId)) return
    const relative = relativeToWorkspace(root, focus.path)
    if (relative === undefined || relative === '') {
      setNotice(t('outside', { path: focus.path }))
      return
    }
    const parents = ancestorsOf(relative)
    setExpanded(current => new Set([...current, ...parents]))
    for (const parent of parents) void loadDirectory(parent)
    void showFile(relative)
    // `focus.request` is the trigger: the same file asked for twice reopens.
  }, [focus?.request]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleDirectory = useCallback((path: string) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
    if (listings[path] === undefined) void loadDirectory(path)
  }, [listings, loadDirectory])

  if (sessionId === undefined || workspace === undefined || root === undefined) {
    return <p className={css['empty']}>{t('noWorkspace')}</p>
  }

  const renderEntries = (path: string, depth: number): React.ReactNode => {
    const listing = listings[path]
    if (listing === undefined || listing.state === 'loading') {
      return <p className={css['rowNote']} style={{ paddingLeft: 12 + depth * 14 }}>{t('loading')}</p>
    }
    if (listing.state === 'failed') {
      return <p className={css['rowError']} style={{ paddingLeft: 12 + depth * 14 }}>{listing.message}</p>
    }
    if (listing.value.entries.length === 0) {
      return <p className={css['rowNote']} style={{ paddingLeft: 12 + depth * 14 }}>{t('emptyFolder')}</p>
    }
    return (
      <>
        {listing.value.entries.map((entry: FilesEntryValue) => {
          const open = expanded.has(entry.path)
          const current = viewing !== undefined
            && (viewing.state === 'ready' ? viewing.value.path : viewing.path) === entry.path
          return (
            <div key={entry.path}>
              <button
                type="button"
                className={css['row']}
                style={{ paddingLeft: 8 + depth * 14 }}
                data-current={current || undefined}
                aria-expanded={entry.kind === 'directory' ? open : undefined}
                onClick={() => {
                  if (entry.kind === 'directory') toggleDirectory(entry.path)
                  else void showFile(entry.path)
                }}
              >
                <span className={css['chevron']} aria-hidden="true">
                  {entry.kind === 'directory'
                    ? (open ? <IconChevronDownOutline14 size={12} /> : <IconChevronRightOutline14 size={12} />)
                    : null}
                </span>
                <span className={css['glyph']} aria-hidden="true">
                  {entry.kind === 'directory'
                    ? (open ? <IconFolderOpen16 size={15} /> : <IconFolderClose16 size={15} />)
                    : <DocumentFileIcon className={css['fileIcon']} />}
                </span>
                <span className={css['name']}>{entry.name}</span>
                {entry.size === undefined ? null : <span className={css['size']}>{fileSizeText(entry.size)}</span>}
              </button>
              {entry.kind === 'directory' && open ? renderEntries(entry.path, depth + 1) : null}
            </div>
          )
        })}
        {listing.value.truncated
          ? <p className={css['rowNote']} style={{ paddingLeft: 12 + depth * 14 }}>{t('listTruncated')}</p>
          : null}
      </>
    )
  }

  const viewedPath = viewing === undefined
    ? undefined
    : viewing.state === 'ready' ? viewing.value.path : viewing.path

  return (
    <div className={css['root']}>
      <div className={css['bar']}>
        <span className={css['workspace']} title={root}>{workspace.title}</span>
        <button
          type="button"
          className={css['iconButton']}
          aria-label={t('refresh')}
          title={t('refresh')}
          onClick={() => {
            for (const path of expanded) void loadDirectory(path)
            if (viewedPath !== undefined) void showFile(viewedPath)
          }}
        >
          <IconRefreshOutline14 size={14} />
        </button>
      </div>

      <div className={css['tree']} role="tree" aria-label={t('tree')}>
        {renderEntries('', 0)}
      </div>

      {notice === undefined ? null : <p className={css['notice']}>{notice}</p>}

      {viewing === undefined
        ? <p className={css['hint']}>{t('hint')}</p>
        : (
          <div className={css['viewer']}>
            <div className={css['viewerBar']}>
              <span className={css['viewerPath']} title={viewedPath}>{viewedPath}</span>
              {viewing.state === 'ready'
                ? <span className={css['size']}>{fileSizeText(viewing.value.size)}</span>
                : null}
              <button
                type="button"
                className={css['textButton']}
                onClick={() => {
                  if (viewedPath === undefined) return
                  void openExternally(`${root.replace(/\/+$/, '')}/${viewedPath}`).catch((cause: unknown) => {
                    setNotice(messageOf(cause))
                  })
                }}
              >
                {t('openExternally')}
              </button>
            </div>
            {viewing.state === 'loading' ? <p className={css['rowNote']}>{t('loading')}</p> : null}
            {viewing.state === 'failed' ? <p className={css['rowError']}>{viewing.message}</p> : null}
            {viewing.state === 'ready'
              ? (
                <>
                  {viewing.value.truncated
                    ? <p className={css['notice']}>{t('readTruncated', { size: fileSizeText(viewing.value.size) })}</p>
                    : null}
                  <pre className={css['text']}>{viewing.value.text}</pre>
                </>
              )
              : null}
          </div>
        )}
    </div>
  )
}
