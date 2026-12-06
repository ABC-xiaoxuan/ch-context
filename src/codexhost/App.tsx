import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { summarizeActivity } from './activity.ts'
import { CodexHostClient, type HistoryItem, type SessionRow } from './api.ts'
import { Icon } from './components.tsx'
import { GroupInspector } from './GroupInspector.tsx'
import { useGroupMembersUsage, useGroupRoomDetail, useGroupRooms } from './group-hooks.ts'
import { findRoomsForThread, type GroupMember } from './groups.ts'
import { Inspector } from './Inspector.tsx'
import { Overview } from './Overview.tsx'
import {
  useCurrentSession,
  useHarnessResolver,
  useHistory,
  useHostUsageStatistics,
  useLocale,
  useOverviewUsage,
  useSessions,
  useThreadTree,
  useUsage,
  type ViewContext,
} from './hooks.ts'
import { fmt } from '../client/format.ts'
import { HarnessIcon, resolveHarnessDescriptor } from './harness.tsx'
import { isThreadId, occupancyOf, recordOf } from './model.ts'
import { translator } from './i18n.ts'
import { relatedSessions } from './relationships.ts'
import type { UsageStatisticsRange } from './usage-statistics.ts'
import {
  buildDiagnosticJson,
  buildDiagnosticMarkdown,
  downloadTextFile,
  safeFileSlug,
} from './report.ts'
import { useConversationSurface } from './conversation-surface.ts'
import { acquireBundledFonts } from './fonts.ts'

const EMPTY_ROWS: readonly SessionRow[] = []
const EMPTY_ITEMS: readonly HistoryItem[] = []
const overviewClient = new CodexHostClient()
const MAX_MERGED_SESSIONS = 150

export type PaletteTheme = 'crisp' | 'graphite' | 'paper' | 'slate'
export type DensityMode = 'comfortable' | 'compact'
export type FontPreset = 'modern' | 'mono-metrics' | 'system'

export interface AppProps {
  ctx: ViewContext
  sessionId?: string
  projection?: unknown
  embedded?: boolean
  surfaceKind?: 'default' | 'right-sidebar'
  palette?: PaletteTheme
  density?: DensityMode
  font?: FontPreset
  headerLeading?: ReactNode
  headerMeta?: ReactNode
  headerActions?: ReactNode
}

export function App({
  ctx,
  sessionId,
  projection,
  embedded = false,
  surfaceKind = 'default',
  palette = 'crisp',
  density = 'comfortable',
  font = 'modern',
  headerLeading,
  headerMeta,
  headerActions,
}: AppProps): ReactElement {
  const surface = useRef<HTMLDivElement>(null)
  useConversationSurface(surface, embedded && surfaceKind === 'default')
  useEffect(() => acquireBundledFonts(surface.current?.ownerDocument), [])
  const locale = useLocale(ctx)
  const t = useMemo(() => translator(locale), [locale])
  const current = useCurrentSession(ctx)
  const threadTree = useThreadTree(ctx)
  const harnessResolver = useHarnessResolver(ctx)
  const [hostStatsRange, setHostStatsRange] = useState<UsageStatisticsRange>('7d')
  const [picked, setPicked] = useState<string | undefined>()
  const [selectedGroupId, setSelectedGroupId] = useState<string | undefined>()
  const [chooserOpen, setChooserOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [heroHidden, setHeroHidden] = useState(false)
  const [mode, setMode] = useState<'overview' | 'inspector' | 'group'>('inspector')
  const candidate = sessionId ?? picked ?? current
  const selected = isThreadId(candidate) ? candidate : undefined
  const activeView = embedded
    ? 'inspector'
    : mode === 'group' && selectedGroupId
      ? 'group'
      : selected
        ? mode === 'group'
          ? 'inspector'
          : mode
        : 'overview'
  const [revision, setRevision] = useState(0)
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const [pageIndex, setPageIndex] = useState(0)
  const [extraRows, setExtraRows] = useState<SessionRow[]>([])
  const [extraCursor, setExtraCursor] = useState<string | null | undefined>(undefined)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreAbortRef = useRef<AbortController | null>(null)
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const [exportStatus, setExportStatus] = useState<'idle' | 'copied' | 'downloaded' | 'failed'>(
    'idle',
  )
  const list = useSessions(cursors[pageIndex] ?? null, revision)
  useEffect(() => {
    loadMoreAbortRef.current?.abort()
    loadMoreAbortRef.current = null
    setExtraRows([])
    setExtraCursor(undefined)
    setLoadingMore(false)
  }, [pageIndex, revision])
  useEffect(() => () => loadMoreAbortRef.current?.abort(), [])
  const listRows = useMemo(() => {
    const base = list.page?.items ?? EMPTY_ROWS
    if (extraRows.length === 0) return base
    const seen = new Set(base.map((item) => item.id))
    const merged = [...base]
    for (const item of extraRows) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        merged.push(item)
      }
    }
    return merged
  }, [list.page?.items, extraRows])
  const overviewEnabled = !embedded && activeView === 'overview'
  const inspectorEnabled = activeView === 'inspector'
  const groupViewEnabled = !embedded && activeView === 'group' && Boolean(selectedGroupId)
  const overviewUsage = useOverviewUsage(listRows, overviewEnabled, revision)
  const hostStats = useHostUsageStatistics(hostStatsRange, overviewEnabled, revision)
  const groupRooms = useGroupRooms(overviewEnabled || inspectorEnabled, revision)
  const groupDetail = useGroupRoomDetail(selectedGroupId, groupViewEnabled, revision)
  const groupMembersUsage = useGroupMembersUsage(groupDetail.room, groupViewEnabled, revision)
  const selectedMemberships = useMemo(
    () => (selected ? findRoomsForThread(groupRooms.rooms, selected) : []),
    [groupRooms.rooms, selected],
  )
  const usage = useUsage(selected, projection, revision, inspectorEnabled)
  const history = useHistory(selected, revision, usage.snapshotSequence || null, inspectorEnabled)
  const historyItems = history.page?.items ?? EMPTY_ITEMS
  const summary = useMemo(
    () => (history.page ? summarizeActivity(history.page.items) : null),
    [history.page],
  )
  const row = useMemo(() => listRows.find((item) => item.id === selected), [listRows, selected])
  const filtered = useMemo(() => {
    if (embedded || !chooserOpen) return EMPTY_ROWS
    const needle = query.toLocaleLowerCase()
    return listRows.filter(
      (item) =>
        isThreadId(item.id) &&
        (!needle ||
          `${item.title} ${item.harness ?? ''} ${item.cwd ?? ''}`
            .toLocaleLowerCase()
            .includes(needle)),
    )
  }, [embedded, chooserOpen, listRows, query])
  useEffect(() => {
    setCopied('idle')
    setExportStatus('idle')
    setExportOpen(false)
    setHeroHidden(false)
  }, [selected, activeView])
  const refresh = useCallback((): void => setRevision((value) => value + 1), [])
  const select = useCallback(
    (id: string): void => {
      if (embedded) {
        const workspace = recordOf(ctx.get('uiWorkspace'))
        if (typeof workspace?.openSession === 'function') workspace.openSession(id)
        return
      }
      setPicked(id)
      setMode('inspector')
      setChooserOpen(false)
    },
    [embedded, ctx],
  )
  const selectGroup = useCallback((roomId: string): void => {
    setSelectedGroupId(roomId)
    setMode('group')
    setChooserOpen(false)
  }, [])
  const inspectGroupMember = useCallback(
    (member: GroupMember): void => {
      setPicked(member.threadId)
      setMode('inspector')
    },
    [],
  )
  const openMemberThread = useCallback(
    (threadId: string): void => {
      const workspace = recordOf(ctx.get('uiWorkspace'))
      if (typeof workspace?.openSession === 'function') {
        workspace.openSession(threadId)
        return
      }
      setPicked(threadId)
      setMode('inspector')
    },
    [ctx],
  )
  const onPrevPage = useCallback(() => setPageIndex((value) => Math.max(0, value - 1)), [])
  const nextCursor = extraCursor !== undefined ? extraCursor : (list.page?.nextCursor ?? null)
  const onNextPage = useCallback(() => {
    const baseNext = list.page?.nextCursor ?? null
    if (!baseNext) return
    setCursors((values) => [...values.slice(0, pageIndex + 1), baseNext])
    setPageIndex((value) => value + 1)
  }, [list.page?.nextCursor, pageIndex])
  const onLoadMore = useCallback(() => {
    if (!nextCursor || loadingMore || listRows.length >= MAX_MERGED_SESSIONS) return
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    loadMoreAbortRef.current = controller
    setLoadingMore(true)
    void overviewClient
      .listSessions(nextCursor, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        setExtraRows((previous) => [...previous, ...page.items].slice(0, MAX_MERGED_SESSIONS))
        setExtraCursor(page.nextCursor)
        setLoadingMore(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadingMore(false)
      })
  }, [nextCursor, loadingMore, listRows.length])
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          { threadId: selected, observedAt: usage.updatedAt, usage: usage.usage },
          null,
          2,
        ),
      )
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }
  const workspaceName = row?.cwd?.split(/[\\/]/).filter(Boolean).at(-1)
  const treeNode = selected ? threadTree?.nodes[selected] : undefined
  const currentTitle = row?.title || treeNode?.title || selected || t('noSession')
  const harnessDesc = useMemo(
    () =>
      resolveHarnessDescriptor(
        row?.harness ?? treeNode?.harnessId,
        row?.harnessName,
        harnessResolver,
      ),
    [row?.harness, row?.harnessName, treeNode?.harnessId, harnessResolver],
  )
  const currentHarness = harnessDesc.name
  const buildReportInput = () => ({
    threadId: selected ?? '',
    title: currentTitle,
    harness: currentHarness,
    cwd: row?.cwd,
    exportedAt: Date.now(),
    usage: usage.usage,
    summary,
    items: historyItems,
    related: selected ? relatedSessions(listRows, selected, threadTree) : [],
  })
  const copyReportMarkdown = async (): Promise<void> => {
    if (!selected) return
    try {
      await navigator.clipboard.writeText(buildDiagnosticMarkdown(buildReportInput(), locale))
      setExportStatus('copied')
      setExportOpen(false)
    } catch {
      setExportStatus('failed')
    }
  }
  const downloadReport = (format: 'md' | 'json'): void => {
    if (!selected) return
    const input = buildReportInput()
    const slug = safeFileSlug(currentTitle, selected)
    const content =
      format === 'md'
        ? buildDiagnosticMarkdown(input, locale)
        : JSON.stringify(buildDiagnosticJson(input), null, 2)
    const ok = downloadTextFile(
      `ch-context-${slug}.${format}`,
      content,
      format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8',
    )
    setExportStatus(ok ? 'downloaded' : 'failed')
    setExportOpen(false)
  }
  const stickyOcc = activeView === 'inspector' && heroHidden ? occupancyOf(usage.usage) : null
  const stickyTone =
    stickyOcc && stickyOcc.percent >= 85
      ? 'is-danger'
      : stickyOcc && stickyOcc.percent >= 65
        ? 'is-warn'
        : ''
  return (
    <div
      ref={surface}
      className={`ch-context ${embedded ? 'ch-embedded' : ''} ${surfaceKind === 'right-sidebar' ? 'ch-right-sidebar' : ''}`}
      data-ch-palette={palette}
      data-ch-density={density}
      data-ch-font={font}
      lang={locale.startsWith('zh') ? 'zh-CN' : 'en'}
    >
      <div className="ch-shell">
        <header className={`ch-page-heading ${embedded ? 'ch-heading-embedded' : ''}`}>
          <div className="ch-heading-left">
            {headerLeading}
            <div className="ch-heading-title">
              <div className="ch-brand-icon" aria-hidden="true">
                <Icon size={14} />
              </div>
              <div className="ch-brand-stack">
                {!embedded ? <h1>{t('title')}</h1> : <span className="ch-brand-name">CH CONTEXT</span>}
                <div className="ch-brand">
                  <span>CH-CONTEXT</span>
                  <a
                    className="ch-version"
                    href="https://github.com/ABC-xiaoxuan/ch-context"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {__CH_CONTEXT_VERSION__}
                  </a>
                </div>
              </div>
            </div>
            {headerMeta}
            {selected && row?.handoff && (
              <span
                className="ch-meta-tag is-handoff"
                title={`${t('handoffFrom')} ${row.handoff.sourceHarnessLabel ?? row.handoff.sourceHarnessId} (${row.handoff.boundaryTurnNumber}/${row.handoff.totalTurns})`}
              >
                {t('handoffBadge')} · {row.handoff.sourceHarnessLabel ?? row.handoff.sourceHarnessId}
              </span>
            )}
            {selected && row?.roleName && <span className="ch-meta-tag">{row.roleName}</span>}
            {!embedded &&
              selected &&
              activeView === 'inspector' &&
              selectedMemberships.slice(0, 2).map((membership) => (
                <button
                  key={membership.room.roomId}
                  type="button"
                  className="ch-mini-button ch-group-back-btn"
                  title={`${t('groupBadge')}: ${membership.room.title}`}
                  onClick={() => selectGroup(membership.room.roomId)}
                >
                  {t('groupBadge')} · {membership.room.title}
                </button>
              ))}
            {!embedded && (
              <>
                <span className="ch-divider-v" aria-hidden="true" />
                <div className="ch-seg ch-view-seg" role="tablist" aria-label={t('title')}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeView === 'overview'}
                    className={activeView === 'overview' ? 'is-active' : ''}
                    onClick={() => {
                      setMode('overview')
                      setChooserOpen(false)
                    }}
                  >
                    {t('overview')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeView === 'inspector'}
                    className={activeView === 'inspector' ? 'is-active' : ''}
                    disabled={!selected}
                    onClick={() => setMode('inspector')}
                  >
                    {t('inspectorView')}
                  </button>
                  {selectedGroupId && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeView === 'group'}
                      className={activeView === 'group' ? 'is-active' : ''}
                      onClick={() => setMode('group')}
                    >
                      {t('groupRoomView')}
                    </button>
                  )}
                </div>
                <details
                  className="ch-session-picker"
                  open={chooserOpen}
                  onToggle={(event) => setChooserOpen(event.currentTarget.open)}
                >
                  <summary title={currentTitle}>
                    <span className="ch-meta-tag ch-session-harness ch-harness-tag">
                      <HarnessIcon icon={harnessDesc.icon} size={12} />
                      {currentHarness}
                    </span>
                    <strong>{row?.title || (selected ? t('following') : t('noSession'))}</strong>
                    {workspaceName && <span className="ch-meta-tag is-muted">{workspaceName}</span>}
                    <small aria-hidden="true">▾</small>
                  </summary>
                  {chooserOpen && (
                    <div className="ch-session-picker-body">
                      <div className="ch-picker-header">
                        <label className="ch-search">
                          <span aria-hidden="true">⌕</span>
                          <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={t('search')}
                            aria-label={t('search')}
                          />
                        </label>
                        {isThreadId(current) && (
                          <button
                            type="button"
                            className="ch-mini-button"
                            onClick={() => {
                              setPicked(undefined)
                              setMode('inspector')
                              setChooserOpen(false)
                            }}
                          >
                            {t('following')}
                          </button>
                        )}
                      </div>
                      {list.error ? (
                        <div className="ch-error" role="alert">
                          {t('listError')}
                          <span>{list.error}</span>
                          <button type="button" className="ch-mini-button" onClick={refresh}>
                            {t('retry')}
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="ch-session-list" role="list">
                            {list.loading ? (
                              <div
                                className="ch-skeleton ch-session-skeleton"
                                aria-label={t('loading')}
                              />
                            ) : filtered.length === 0 ? (
                              <p className="ch-note">{t('emptyList')}</p>
                            ) : (
                              filtered.map((item) => (
                                <div key={item.id} role="listitem">
                                  <button
                                    type="button"
                                    className={`ch-session ${selected === item.id ? 'is-selected' : ''}`}
                                    aria-pressed={selected === item.id}
                                    title={item.title}
                                    onClick={() => select(item.id)}
                                  >
                                    <span className="ch-session-marker" />
                                    <span className="ch-session-title">
                                      {item.title || item.id}
                                      <small title={item.cwd}>
                                        {item.harness ?? 'CodexHost'}
                                        {item.cwd
                                          ? ` · ${item.cwd.split(/[\\/]/).filter(Boolean).at(-1)}`
                                          : ''}
                                      </small>
                                    </span>
                                    <span aria-hidden="true">↗</span>
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                          <div className="ch-pagination">
                            <small>{t('loadedSearch')}</small>
                            <div>
                              <button
                                type="button"
                                className="ch-mini-button"
                                disabled={pageIndex === 0 || list.loading}
                                onClick={() => setPageIndex((value) => Math.max(0, value - 1))}
                              >
                                {t('previous')}
                              </button>
                              <span>
                                {t('page')} {pageIndex + 1}
                              </span>
                              <button
                                type="button"
                                className="ch-mini-button"
                                disabled={!list.page?.nextCursor || list.loading}
                                onClick={() => {
                                  const next = list.page?.nextCursor
                                  if (!next) return
                                  setCursors((values) => [...values.slice(0, pageIndex + 1), next])
                                  setPageIndex((value) => value + 1)
                                }}
                              >
                                {t('next')}
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </details>
              </>
            )}
          </div>
          <div className="ch-heading-actions">
            {stickyOcc && (
              <span className={`ch-sticky-pill ${stickyTone}`} title={t('occupancy')}>
                <i className="ch-sticky-bar">
                  <em style={{ width: `${Math.min(100, stickyOcc.percent)}%` }} />
                </i>
                <b>{stickyOcc.percent.toFixed(1)}%</b>
                {stickyOcc.used !== undefined && stickyOcc.capacity !== undefined && (
                  <small>
                    {fmt(stickyOcc.used)}/{fmt(stickyOcc.capacity)}
                  </small>
                )}
              </span>
            )}
            {headerActions}
            {selected && activeView === 'inspector' && (
              <span className={`ch-status ${usage.connected ? '' : 'is-offline'}`}>
                <i />
                {t(usage.connected ? 'live' : 'disconnected')}
              </span>
            )}
            {selected && activeView === 'inspector' && (
              <button
                type="button"
                className="ch-mini-button"
                disabled={!usage.usage}
                onClick={() => {
                  void copy()
                }}
              >
                {t(copied === 'done' ? 'copied' : copied === 'failed' ? 'copyFailed' : 'copy')}
              </button>
            )}
            {selected && activeView === 'inspector' && (
              <details
                className="ch-export-menu"
                open={exportOpen}
                onToggle={(event) => setExportOpen(event.currentTarget.open)}
              >
                <summary className="ch-button">
                  {t(
                    exportStatus === 'copied'
                      ? 'reportCopied'
                      : exportStatus === 'downloaded'
                        ? 'reportDownloaded'
                        : exportStatus === 'failed'
                          ? 'copyFailed'
                          : 'exportReport',
                  )}{' '}
                  ▾
                </summary>
                <div className="ch-export-pop" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void copyReportMarkdown()
                    }}
                  >
                    {t('copyMarkdown')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => downloadReport('md')}
                  >
                    {t('downloadMarkdown')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => downloadReport('json')}
                  >
                    {t('downloadJson')}
                  </button>
                </div>
              </details>
            )}
            <button
              type="button"
              className="ch-button"
              disabled={
                activeView === 'overview'
                  ? list.loading
                  : activeView === 'group'
                    ? groupDetail.loading
                    : usage.loading
              }
              onClick={refresh}
            >
              {t(
                (
                  activeView === 'overview'
                    ? list.loading
                    : activeView === 'group'
                      ? groupDetail.loading
                      : usage.loading
                )
                  ? 'loading'
                  : 'refresh',
              )}
            </button>
          </div>
        </header>

        {activeView === 'group' && selectedGroupId ? (
          <GroupInspector
            room={groupDetail.room}
            messages={groupDetail.messages}
            hasMore={groupDetail.hasMore}
            memory={groupDetail.memory}
            memoryLoading={groupDetail.memoryLoading}
            loading={groupDetail.loading}
            loadingOlder={groupDetail.loadingOlder}
            error={groupDetail.error}
            memberUsage={groupMembersUsage.byThreadId}
            memberUsageLoading={groupMembersUsage.loading}
            harnessResolver={harnessResolver}
            onInspectMember={inspectGroupMember}
            onOpenMemberThread={openMemberThread}
            onLoadEarlier={groupDetail.loadEarlier}
            onRetry={refresh}
            t={t}
          />
        ) : activeView === 'overview' ? (
          <Overview
            rows={listRows}
            usageById={overviewUsage}
            loading={list.loading}
            error={list.error}
            selected={selected}
            hasSelected={Boolean(selected)}
            pageIndex={pageIndex}
            hasNext={Boolean(nextCursor)}
            locale={locale}
            hostStats={hostStats}
            hostStatsRange={hostStatsRange}
            onHostStatsRangeChange={setHostStatsRange}
            groupRooms={groupRooms.rooms}
            onSelectGroup={selectGroup}
            harnessResolver={harnessResolver}
            onPrev={onPrevPage}
            onNext={onNextPage}
            onLoadMore={listRows.length < MAX_MERGED_SESSIONS ? onLoadMore : undefined}
            loadingMore={loadingMore}
            onSelect={select}
            onRetry={refresh}
            t={t}
          />
        ) : !selected ? (
          <div className="ch-empty">
            <Icon size={28} />
            <h2>{t('noSession')}</h2>
            <p>{t('choose')}</p>
          </div>
        ) : (
          <>
            {usage.error && (
              <div className="ch-error" role="alert">
                {t('usageError')}
                <span>{usage.error}</span>
                <button type="button" className="ch-mini-button" onClick={refresh}>
                  {t('retry')}
                </button>
              </div>
            )}
            {!usage.usage && !usage.error && !usage.loading && (
              <p className="ch-note ch-availability">{t('noUsage')}</p>
            )}
            <Inspector
              key={selected}
              usage={usage}
              history={history}
              summary={summary}
              rows={listRows}
              tree={threadTree}
              groupMemberships={selectedMemberships}
              harnessResolver={harnessResolver}
              locale={locale}
              selected={selected}
              currentTitle={currentTitle}
              currentHarness={currentHarness}
              currentHarnessIcon={harnessDesc.icon}
              scrollContainerRef={surface}
              onHeroVisibility={setHeroHidden}
              onSelectGroup={!embedded ? selectGroup : undefined}
              onSelect={select}
              retry={refresh}
              t={t}
            />
          </>
        )}
        <footer className="ch-footer">
          <span>ch-context · {t('readOnly')}</span>
          <span>{t('localOnly')}</span>
        </footer>
      </div>
    </div>
  )
}
