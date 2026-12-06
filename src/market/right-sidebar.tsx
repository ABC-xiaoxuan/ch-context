import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { App, type DensityMode, type FontPreset, type PaletteTheme } from '../codexhost/App.tsx'
import { Icon } from '../codexhost/components.tsx'
import { GroupInspector } from '../codexhost/GroupInspector.tsx'
import { useGroupMembersUsage, useGroupRoomDetail } from '../codexhost/group-hooks.ts'
import { aggregateGroupUsage, type GroupMember } from '../codexhost/groups.ts'
import { useHarnessResolver, type ViewContext } from '../codexhost/hooks.ts'
import { translator } from '../codexhost/i18n.ts'
import { isThreadId } from '../codexhost/model.ts'
import { getThreadOccupancy, subscribeThreadOccupancy } from '../codexhost/sample-store.ts'
import { MarketErrorBoundary } from './error-boundary.tsx'
import type { GroupPageBridge } from './group-bridge.ts'
import type { SessionBridge } from './session-bridge.ts'
import type { ShadowMountManager } from './shadow.ts'
import type {
  WebExtensionActiveSession,
  WebExtensionApi,
  WebExtensionRightSidebarTabContext,
} from './types.ts'

export const RIGHT_SIDEBAR_TAB_ID = 'context'

export interface RightSidebarPreferencesSnapshot {
  readonly active: 'en' | 'zh-CN'
  readonly palette: PaletteTheme
  readonly density: DensityMode
  readonly font: FontPreset
}

export interface RightSidebarPreferencesSource {
  getSnapshot(): RightSidebarPreferencesSnapshot
  subscribe(listener: () => void): () => void
}

export interface RightSidebarHandle {
  readonly available: boolean
  open(): boolean
  toggle(): boolean
  dispose(): void
}

const noop = (): void => undefined

function GroupRightSidebarView({
  roomId,
  context,
  pref,
  sessionBridge,
  viewCtx,
  languageAction,
}: {
  roomId: string
  context: WebExtensionRightSidebarTabContext
  pref: RightSidebarPreferencesSnapshot
  sessionBridge: SessionBridge
  viewCtx: ViewContext
  languageAction: ReactElement
}): ReactElement {
  const [revision, setRevision] = useState(0)
  const [inspectedMember, setInspectedMember] = useState<GroupMember | null>(null)
  const t = useMemo(() => translator(pref.active), [pref.active])
  const harnessResolver = useHarnessResolver(viewCtx)

  useEffect(() => {
    setInspectedMember(null)
  }, [roomId])

  const detail = useGroupRoomDetail(roomId, !inspectedMember, revision)
  const memberUsage = useGroupMembersUsage(detail.room, !inspectedMember, revision)
  const aggregate = useMemo(
    () => (detail.room ? aggregateGroupUsage(detail.room, memberUsage.byThreadId) : null),
    [detail.room, memberUsage.byThreadId],
  )

  const readMemberOcc = useCallback(
    () => getThreadOccupancy(inspectedMember?.threadId),
    [inspectedMember?.threadId],
  )
  const inspectedOcc = useSyncExternalStore(
    subscribeThreadOccupancy,
    readMemberOcc,
    readMemberOcc,
  )

  useEffect(() => {
    if (context.signal.aborted) return
    try {
      if (inspectedMember) {
        if (inspectedOcc) {
          const rounded = Math.round(inspectedOcc.percent)
          context.setTitle({
            en: `${inspectedMember.displayName} · ${rounded}%`,
            'zh-CN': `${inspectedMember.displayName} · ${rounded}%`,
          })
        } else {
          context.setTitle({
            en: `${inspectedMember.displayName} · Context`,
            'zh-CN': `${inspectedMember.displayName} · 上下文`,
          })
        }
      } else if (aggregate?.peakPercent !== null && aggregate?.peakPercent !== undefined) {
        const rounded = Math.round(aggregate.peakPercent)
        context.setTitle({
          en: `Group · ${rounded}%`,
          'zh-CN': `群聊 · ${rounded}%`,
        })
      } else if (aggregate) {
        context.setTitle({
          en: `Group · ${aggregate.activeMembers}`,
          'zh-CN': `群聊 · ${aggregate.activeMembers}`,
        })
      } else {
        context.setTitle({
          en: 'Group Context',
          'zh-CN': '群聊上下文',
        })
      }
    } catch {}
  }, [context, inspectedMember, inspectedOcc, aggregate])

  const tabViewCtx = useMemo<ViewContext>(() => {
    const workspace = {
      openSession(id: string): void {
        sessionBridge.openThread(id)
      },
    }
    return {
      locale: viewCtx.locale,
      get(name: string): unknown {
        if (name === 'uiWorkspace') return workspace
        return viewCtx.get(name)
      },
    }
  }, [viewCtx, sessionBridge])

  if (inspectedMember) {
    return (
      <MarketErrorBoundary locale={pref.active}>
        <App
          ctx={tabViewCtx}
          sessionId={inspectedMember.threadId}
          embedded
          surfaceKind="right-sidebar"
          palette={pref.palette}
          density={pref.density}
          font={pref.font}
          headerLeading={
            <button
              type="button"
              className="ch-mini-button ch-group-back-btn"
              onClick={() => setInspectedMember(null)}
            >
              ← {t('groupBackToRoom')}
            </button>
          }
          headerMeta={
            <span className="ch-embedded-session-pill" title={inspectedMember.displayName}>
              {inspectedMember.displayName}
            </span>
          }
          headerActions={languageAction}
        />
      </MarketErrorBoundary>
    )
  }

  return (
    <MarketErrorBoundary locale={pref.active}>
      <div
        className="ch-context ch-embedded ch-right-sidebar"
        data-ch-palette={pref.palette}
        data-ch-density={pref.density}
        data-ch-font={pref.font}
        lang={pref.active}
      >
        <div className="ch-shell">
          <header className="ch-page-heading">
            <div className="ch-heading-title">
              <span className="ch-meta-tag is-group-mode">{t('groupRoomView')}</span>
            </div>
            <div className="ch-heading-actions">
              {languageAction}
              <span className={`ch-status ${detail.connected ? '' : 'is-offline'}`}>
                <i />
                {t(detail.connected ? 'live' : 'disconnected')}
              </span>
              <button
                type="button"
                className="ch-mini-button"
                onClick={() => setRevision((value) => value + 1)}
              >
                {t('refresh')}
              </button>
            </div>
          </header>
          <GroupInspector
            room={detail.room}
            messages={detail.messages}
            hasMore={detail.hasMore}
            memory={detail.memory}
            memoryLoading={detail.memoryLoading}
            loading={detail.loading}
            loadingOlder={detail.loadingOlder}
            error={detail.error}
            memberUsage={memberUsage.byThreadId}
            memberUsageLoading={memberUsage.loading}
            harnessResolver={harnessResolver}
            onInspectMember={(member) => setInspectedMember(member)}
            onOpenMemberThread={(threadId) => {
              sessionBridge.openThread(threadId)
            }}
            onLoadEarlier={detail.loadEarlier}
            onRetry={() => setRevision((value) => value + 1)}
            t={t}
          />
        </div>
      </div>
    </MarketErrorBoundary>
  )
}

function RightSidebarTabBody({
  context,
  preferences,
  sessionBridge,
  groupBridge,
  viewCtx,
  languageAction,
}: {
  context: WebExtensionRightSidebarTabContext
  preferences: RightSidebarPreferencesSource
  sessionBridge: SessionBridge
  groupBridge?: GroupPageBridge
  viewCtx: ViewContext
  languageAction: ReactElement
}): ReactElement {
  const pref = useSyncExternalStore(
    preferences.subscribe,
    preferences.getSnapshot,
    preferences.getSnapshot,
  )
  const fallbackGroupSnapshot = useMemo(() => ({ inGroupPage: false, activeRoomId: null }), [])
  const subscribeGroup = useCallback(
    (listener: () => void) => (groupBridge ? groupBridge.subscribe(listener) : noop),
    [groupBridge],
  )
  const getGroupSnapshot = useCallback(
    () => (groupBridge ? groupBridge.getSnapshot() : fallbackGroupSnapshot),
    [groupBridge, fallbackGroupSnapshot],
  )
  const groupState = useSyncExternalStore(subscribeGroup, getGroupSnapshot, getGroupSnapshot)

  const [liveSession, setLiveSession] = useState<WebExtensionActiveSession | null>(
    () => context.session,
  )
  const [localSessionId, setLocalSessionId] = useState<string | undefined>(undefined)

  useEffect(() => {
    setLiveSession(context.session)
    setLocalSessionId(undefined)
    return context.onSessionChange((next) => {
      setLiveSession(next)
    })
  }, [context])

  const effectiveThreadId = useMemo(() => {
    if (localSessionId && isThreadId(localSessionId)) return localSessionId
    if (liveSession?.isBlank || liveSession?.isRemote) return undefined
    const candidate = liveSession?.id ?? context.sessionId
    return isThreadId(candidate) ? candidate : undefined
  }, [localSessionId, liveSession, context.sessionId])

  const readOccupancy = useCallback(
    () => getThreadOccupancy(effectiveThreadId),
    [effectiveThreadId],
  )
  const occupancy = useSyncExternalStore(subscribeThreadOccupancy, readOccupancy, readOccupancy)

  useEffect(() => {
    if (groupState.activeRoomId || context.signal.aborted) return
    try {
      if (occupancy) {
        const rounded = Math.round(occupancy.percent)
        context.setTitle({
          en: `Context · ${rounded}%`,
          'zh-CN': `上下文 · ${rounded}%`,
        })
      } else {
        context.setTitle(null)
      }
    } catch {}
  }, [context, occupancy, groupState.activeRoomId])

  const tabViewCtx = useMemo<ViewContext>(() => {
    const workspace = {
      openSession(id: string): void {
        if (!sessionBridge.openThread(id, () => setLocalSessionId(id))) {
          setLocalSessionId(id)
        }
      },
    }
    return {
      locale: viewCtx.locale,
      get(name: string): unknown {
        if (name === 'uiWorkspace') return workspace
        return viewCtx.get(name)
      },
    }
  }, [viewCtx, sessionBridge])

  const t = useMemo(() => translator(pref.active), [pref.active])

  if (groupState.activeRoomId) {
    return (
      <GroupRightSidebarView
        roomId={groupState.activeRoomId}
        context={context}
        pref={pref}
        sessionBridge={sessionBridge}
        viewCtx={viewCtx}
        languageAction={languageAction}
      />
    )
  }

  if (!effectiveThreadId && (liveSession?.isRemote || liveSession?.isBlank)) {
    return (
      <div
        className="ch-context ch-embedded ch-right-sidebar"
        data-ch-palette={pref.palette}
        data-ch-density={pref.density}
        data-ch-font={pref.font}
        lang={pref.active}
      >
        <div className="ch-shell">
          <div className="ch-empty">
            <Icon size={28} />
            <h2>{t('title')}</h2>
            <p>{t(liveSession.isRemote ? 'remoteSessionNote' : 'blankSessionNote')}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <MarketErrorBoundary locale={pref.active}>
      <App
        ctx={tabViewCtx}
        sessionId={effectiveThreadId}
        embedded={Boolean(effectiveThreadId)}
        surfaceKind="right-sidebar"
        palette={pref.palette}
        density={pref.density}
        font={pref.font}
        headerActions={languageAction}
      />
    </MarketErrorBoundary>
  )
}

export function createRightSidebarIntegration({
  api,
  preferences,
  sessionBridge,
  groupBridge,
  viewCtx,
  shadowManager,
  languageAction,
}: {
  api: WebExtensionApi
  preferences: RightSidebarPreferencesSource
  sessionBridge: SessionBridge
  groupBridge?: GroupPageBridge
  viewCtx: ViewContext
  shadowManager: ShadowMountManager
  languageAction: ReactElement
}): RightSidebarHandle {
  const rs = api.rightSidebar
  if (
    api.signal.aborted ||
    !rs ||
    typeof rs.registerTab !== 'function' ||
    typeof rs.openTab !== 'function' ||
    typeof rs.toggleTab !== 'function'
  ) {
    return {
      available: false,
      open: () => false,
      toggle: () => false,
      dispose: noop,
    }
  }

  let disposed = false
  let unregister: (() => void) | undefined
  let iconUrl: string | undefined
  try {
    iconUrl = api.assets.url('assets/icon.png')
  } catch {
    iconUrl = undefined
  }

  try {
    unregister = rs.registerTab({
      id: RIGHT_SIDEBAR_TAB_ID,
      title: { en: 'Context Insights', 'zh-CN': '上下文洞察' },
      description: {
        en: 'Inspect context occupancy, usage, group chats, timeline, tools, files and thread tree.',
        'zh-CN': '查看会话与群聊的上下文占用、用量、时间线、工具、文件与会话树。',
      },
      ...(iconUrl ? { icon: iconUrl } : {}),
      multiple: false,
      keepMounted: false,
      showInGuide: true,
      pinInStrip: true,
      render: (container, context) =>
        shadowManager.mount(
          container,
          context.signal,
          <RightSidebarTabBody
            context={context}
            preferences={preferences}
            sessionBridge={sessionBridge}
            groupBridge={groupBridge}
            viewCtx={viewCtx}
            languageAction={languageAction}
          />,
          'sidebar',
        ),
    })
  } catch {
    return {
      available: false,
      open: () => false,
      toggle: () => false,
      dispose: noop,
    }
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    const stop = unregister
    unregister = undefined
    try {
      stop?.()
    } catch {}
  }

  return {
    available: true,
    open(): boolean {
      if (disposed || api.signal.aborted) return false
      try {
        return rs.openTab(RIGHT_SIDEBAR_TAB_ID, { revealIfOpened: true })
      } catch {
        return false
      }
    },
    toggle(): boolean {
      if (disposed || api.signal.aborted) return false
      try {
        return rs.toggleTab(RIGHT_SIDEBAR_TAB_ID, { revealIfOpened: true })
      } catch {
        return false
      }
    },
    dispose,
  }
}
