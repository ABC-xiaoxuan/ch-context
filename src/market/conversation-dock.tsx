import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { fmt } from '../client/format.ts'
import { CodexHostClient } from '../codexhost/api.ts'
import { App, type DensityMode, type FontPreset, type PaletteTheme } from '../codexhost/App.tsx'
import { Icon } from '../codexhost/components.tsx'
import { formatUsd } from '../codexhost/format.ts'
import type { ViewContext } from '../codexhost/hooks.ts'
import { translator } from '../codexhost/i18n.ts'
import { isThreadId, usageOf } from '../codexhost/model.ts'
import {
  getThreadOccupancy,
  publishThreadUsage,
  subscribeThreadOccupancy,
} from '../codexhost/sample-store.ts'
import { MarketErrorBoundary } from './error-boundary.tsx'
import type { GroupPageBridge } from './group-bridge.ts'
import type { RightSidebarHandle } from './right-sidebar.tsx'
import type { SessionBridge } from './session-bridge.ts'
import type { ShadowMountManager } from './shadow.ts'
import type { WebExtensionApi, WebExtensionMount } from './types.ts'

export type InConversationLayout = 'auto' | 'sidebar' | 'drawer' | 'full'

export interface InlinePreferencesSnapshot {
  readonly active: 'en' | 'zh-CN'
  readonly palette: PaletteTheme
  readonly density: DensityMode
  readonly font: FontPreset
  readonly overlayMode?: InConversationLayout
  readonly dockLiveBadge?: boolean
}

export interface InlinePreferencesSource {
  getSnapshot(): InlinePreferencesSnapshot
  subscribe(listener: () => void): () => void
  selectOverlayMode?(mode: InConversationLayout): Promise<void>
}

interface DockStateSnapshot {
  readonly open: boolean
  readonly dockMounted: boolean
  readonly conversationPhase: string | null
  readonly localSessionId: string | undefined
}

interface DockController {
  getSnapshot(): DockStateSnapshot
  subscribe(listener: () => void): () => void
  toggle(): void
  close(): void
  setLocalSession(id: string): void
  registerDockTrigger(element: HTMLButtonElement | null): void
  registerFabTrigger(element: HTMLButtonElement | null): void
  fulfillPendingFocus(element: HTMLButtonElement | null): void
}

const noop = (): void => undefined
const dockClient = new CodexHostClient()

function isEditableEventTarget(event: KeyboardEvent): boolean {
  const path = event.composedPath?.() ?? [event.target]
  for (const node of path) {
    if (!(node instanceof HTMLElement)) continue
    const tag = node.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable)
      return true
  }
  return false
}

function isOwnDomNode(node: Node, owned: ReadonlySet<HTMLElement>, extensionId: string): boolean {
  if (!(node instanceof HTMLElement)) return false
  return (
    owned.has(node) ||
    node.getAttribute('data-cx-web-ext-mount') === extensionId ||
    node.hasAttribute('data-ch-context-host')
  )
}

function isIrrelevantMutation(
  record: MutationRecord,
  owned: ReadonlySet<HTMLElement>,
  extensionId: string,
): boolean {
  if (isOwnDomNode(record.target, owned, extensionId)) return true
  if (record.type === 'childList') {
    const nodes = [...record.addedNodes, ...record.removedNodes]
    if (nodes.length === 0) return true
    return nodes.every(
      (node) => node.nodeType !== 1 || isOwnDomNode(node, owned, extensionId),
    )
  }
  if (record.type === 'attributes') {
    return !(
      record.target instanceof HTMLElement &&
      (record.target.hasAttribute('data-cx-region') || record.attributeName === 'data-cx-region')
    )
  }
  return false
}

function triggerVisibility(
  hasSessionApi: boolean,
  activeId: string | undefined,
  activeBlank: boolean,
  activeRemote: boolean,
  phase: string | null,
): boolean {
  if (hasSessionApi) return Boolean(activeId && !activeBlank && !activeRemote && isThreadId(activeId))
  return phase !== 'hero' && phase !== 'settling'
}

function DockTriggerPill({
  controller,
  sessionBridge,
  preferences,
}: {
  controller: DockController
  sessionBridge: SessionBridge
  preferences: InlinePreferencesSource
}): ReactElement | null {
  const dock = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  )
  const session = useSyncExternalStore(
    sessionBridge.subscribe,
    sessionBridge.getSnapshot,
    sessionBridge.getSnapshot,
  )
  const pref = useSyncExternalStore(
    preferences.subscribe,
    preferences.getSnapshot,
    preferences.getSnapshot,
  )
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const visible = triggerVisibility(
    session.hasSessionApi,
    session.active?.id,
    session.active?.isBlank ?? false,
    session.active?.isRemote ?? false,
    dock.conversationPhase,
  )
  const activeThreadId =
    session.hasSessionApi &&
    session.active &&
    !session.active.isBlank &&
    !session.active.isRemote &&
    isThreadId(session.active.id)
      ? session.active.id
      : undefined
  const activeRunning = session.active?.running ?? false
  const prevRunningRef = useRef(activeRunning)
  const runEpochRef = useRef(0)
  const fetchedKeyRef = useRef<string | null>(null)
  if (prevRunningRef.current && !activeRunning) {
    runEpochRef.current += 1
  }
  prevRunningRef.current = activeRunning
  const runEpoch = runEpochRef.current
  const readOccupancy = useCallback(() => getThreadOccupancy(activeThreadId), [activeThreadId])
  const occupancy = useSyncExternalStore(subscribeThreadOccupancy, readOccupancy, readOccupancy)

  useEffect(() => {
    if (
      !visible ||
      dock.open ||
      !pref.dockLiveBadge ||
      !activeThreadId ||
      (typeof document !== 'undefined' && document.visibilityState === 'hidden')
    ) {
      return
    }
    const fetchKey = `${activeThreadId}:${runEpoch}`
    if (fetchedKeyRef.current === fetchKey) return
    if (runEpoch === 0 && getThreadOccupancy(activeThreadId) !== undefined) {
      fetchedKeyRef.current = fetchKey
      return
    }
    fetchedKeyRef.current = fetchKey
    const abortController = new AbortController()
    void dockClient
      .inspectUsage(activeThreadId, abortController.signal)
      .then((value) => {
        if (!abortController.signal.aborted) publishThreadUsage(activeThreadId, usageOf(value))
      })
      .catch(() => {
        if (!abortController.signal.aborted && fetchedKeyRef.current === fetchKey) {
          fetchedKeyRef.current = null
        }
      })
    return () => abortController.abort()
  }, [visible, dock.open, pref.dockLiveBadge, activeThreadId, runEpoch])

  useEffect(() => {
    if (!visible || dock.open) return
    controller.fulfillPendingFocus(buttonRef.current)
  }, [visible, dock.open, controller])

  if (!visible) return null
  const t = translator(pref.active)
  const tone =
    occupancy && occupancy.percent >= 85
      ? 'is-danger'
      : occupancy && occupancy.percent >= 65
        ? 'is-warn'
        : 'is-normal'
  const badgeDetail = occupancy
    ? [
        `${occupancy.percent.toFixed(1)}%`,
        occupancy.used !== undefined && occupancy.capacity !== undefined
          ? `${fmt(occupancy.used)}/${fmt(occupancy.capacity)}`
          : null,
        occupancy.totalCostUsd !== undefined ? formatUsd(occupancy.totalCostUsd) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  return (
    <button
      ref={(element) => {
        buttonRef.current = element
        controller.registerDockTrigger(element)
      }}
      type="button"
      className={`ch-dock-trigger ${dock.open ? 'is-open' : ''}`}
      aria-haspopup="dialog"
      aria-expanded={dock.open}
      title={
        badgeDetail
          ? `${t('inlineTriggerTitle')} (${badgeDetail}) · ${t('overlayShortcutHint')}`
          : `${t('inlineTriggerTitle')} · ${t('overlayShortcutHint')}`
      }
      onClick={controller.toggle}
    >
      <Icon size={12} />
      <span>{t('inlineTrigger')}</span>
      {occupancy && (
        <span className={`ch-dock-badge ${tone}`}>
          <i aria-hidden="true" />
          {Math.round(occupancy.percent)}%
        </span>
      )}
    </button>
  )
}

function ConversationOverlayLayer({
  controller,
  sessionBridge,
  preferences,
  viewCtx,
  languageAction,
}: {
  controller: DockController
  sessionBridge: SessionBridge
  preferences: InlinePreferencesSource
  viewCtx: ViewContext
  languageAction: ReactElement
}): ReactElement {
  const dock = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  )
  const session = useSyncExternalStore(
    sessionBridge.subscribe,
    sessionBridge.getSnapshot,
    sessionBridge.getSnapshot,
  )
  const pref = useSyncExternalStore(
    preferences.subscribe,
    preferences.getSnapshot,
    preferences.getSnapshot,
  )
  const overlayRef = useRef<HTMLDivElement>(null)
  const backButtonRef = useRef<HTMLButtonElement>(null)
  const fabRef = useRef<HTMLButtonElement | null>(null)
  const t = useMemo(() => translator(pref.active), [pref.active])

  const activeThreadId =
    session.hasSessionApi &&
    session.active &&
    !session.active.isBlank &&
    !session.active.isRemote &&
    isThreadId(session.active.id)
      ? session.active.id
      : undefined
  const lockedSessionId = dock.localSessionId ?? activeThreadId
  const embedded = Boolean(lockedSessionId)
  const visible = triggerVisibility(
    session.hasSessionApi,
    session.active?.id,
    session.active?.isBlank ?? false,
    session.active?.isRemote ?? false,
    dock.conversationPhase,
  )
  const showFallbackFab = visible && !dock.dockMounted && !dock.open

  const overlayCtx = useMemo<ViewContext>(() => {
    const workspace = {
      openSession(id: string): void {
        if (!sessionBridge.openThread(id, () => controller.setLocalSession(id))) {
          controller.setLocalSession(id)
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
  }, [viewCtx, sessionBridge, controller])

  useEffect(() => {
    if (!dock.open) return
    const frameId = requestAnimationFrame(() =>
      backButtonRef.current?.focus({ preventScroll: true }),
    )
    return () => cancelAnimationFrame(frameId)
  }, [dock.open])

  useEffect(() => {
    if (!showFallbackFab) return
    controller.fulfillPendingFocus(fabRef.current)
  }, [showFallbackFab, controller])

  useEffect(() => {
    if (!dock.open) return
    const doc = overlayRef.current?.ownerDocument ?? document
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (isEditableEventTarget(event)) return
      const rootNode = overlayRef.current?.getRootNode()
      if (rootNode instanceof ShadowRoot && rootNode.querySelector('.ch-reader-dialog')) {
        return
      }
      event.preventDefault()
      controller.close()
    }
    doc.addEventListener('keydown', onKeyDown)
    return () => doc.removeEventListener('keydown', onKeyDown)
  }, [dock.open, controller])

  const activeTitle =
    dock.localSessionId !== undefined
      ? undefined
      : session.active?.title?.trim() || undefined
  const overlayMode = pref.overlayMode === 'drawer' ? 'drawer' : 'full'

  return (
    <div className="ch-inline-layer" lang={pref.active}>
      {showFallbackFab && (
        <div className="ch-inline-fab-wrap">
          <button
            ref={(element) => {
              fabRef.current = element
              controller.registerFabTrigger(element)
            }}
            type="button"
            className="ch-inline-fab"
            aria-haspopup="dialog"
            aria-expanded={false}
            title={
              session.hasSessionApi ? t('inlineTriggerTitle') : t('inlineTriggerTitleFallback')
            }
            onClick={controller.toggle}
          >
            <Icon size={13} />
            <span>{t('inlineTrigger')}</span>
          </button>
        </div>
      )}
      {dock.open && (
        <div
          ref={overlayRef}
          className={`ch-inline-overlay ${overlayMode === 'drawer' ? 'is-drawer' : ''}`}
          role="dialog"
          aria-modal="false"
          aria-label={t('title')}
        >
          <MarketErrorBoundary locale={pref.active}>
            <App
              ctx={overlayCtx}
              sessionId={lockedSessionId}
              embedded={embedded}
              palette={pref.palette}
              density={pref.density}
              font={pref.font}
              headerLeading={
                <div className="ch-inline-leading">
                  <button
                    ref={backButtonRef}
                    type="button"
                    className="ch-inline-back"
                    onClick={controller.close}
                  >
                    <span aria-hidden="true">←</span>
                    <span>{t('backToChat')}</span>
                  </button>
                  {preferences.selectOverlayMode && (
                    <button
                      type="button"
                      className={`ch-overlay-mode-btn ${overlayMode === 'drawer' ? 'is-active' : ''}`}
                      aria-pressed={overlayMode === 'drawer'}
                      title={overlayMode === 'drawer' ? t('overlayFull') : t('overlayDrawer')}
                      onClick={() => {
                        void preferences.selectOverlayMode?.(
                          overlayMode === 'drawer' ? 'full' : 'drawer',
                        )
                      }}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                      >
                        <rect x="1.75" y="2.5" width="12.5" height="11" rx="2" />
                        {overlayMode === 'drawer' ? (
                          <path d="M5.5 8h5M8 5.5 10.5 8 8 10.5" strokeLinecap="round" strokeLinejoin="round" />
                        ) : (
                          <path d="M10 2.5v11" />
                        )}
                      </svg>
                      <span>{overlayMode === 'drawer' ? t('overlayFull') : t('overlayDrawer')}</span>
                    </button>
                  )}
                </div>
              }
              headerMeta={
                embedded && activeTitle ? (
                  <span className="ch-embedded-session-pill" title={activeTitle}>
                    {activeTitle}
                  </span>
                ) : undefined
              }
              headerActions={languageAction}
            />
          </MarketErrorBoundary>
        </div>
      )}
    </div>
  )
}

export function createConversationDock({
  api,
  preferences,
  sessionBridge,
  groupBridge,
  viewCtx,
  shadowManager,
  languageAction,
  rightSidebar,
}: {
  api: WebExtensionApi
  preferences: InlinePreferencesSource
  sessionBridge: SessionBridge
  groupBridge?: GroupPageBridge
  viewCtx: ViewContext
  shadowManager: ShadowMountManager
  languageAction: ReactElement
  rightSidebar?: RightSidebarHandle
}): () => void {
  if (
    api.signal.aborted ||
    typeof document === 'undefined' ||
    typeof api.dom?.mount !== 'function'
  ) {
    return noop
  }

  const extensionId = api.id ?? 'ch-context'
  let disposed = false
  let scheduled = false
  let domFrameId: number | undefined
  let reconciling = false
  let dockTriggerEl: HTMLButtonElement | null = null
  let fabTriggerEl: HTMLButtonElement | null = null
  let pendingFocusReturn = false
  let focusFrameId: number | undefined
  let overlayMount: WebExtensionMount | undefined
  let overlayUnmount: (() => void) | undefined
  let dockMount: WebExtensionMount | undefined
  let dockUnmount: (() => void) | undefined
  let previousSessionId: string | undefined = (() => {
    const active = sessionBridge.getSnapshot().active
    return active && !active.isBlank && isThreadId(active.id) ? active.id : undefined
  })()

  let state: DockStateSnapshot = {
    open: false,
    dockMounted: false,
    conversationPhase: null,
    localSessionId: undefined,
  }
  const listeners = new Set<() => void>()

  const isAlive = (): boolean => !disposed && !api.signal.aborted

  const cancelFocusReturn = (): void => {
    if (focusFrameId !== undefined) {
      cancelAnimationFrame(focusFrameId)
      focusFrameId = undefined
    }
  }

  const queueFocusOn = (target: HTMLButtonElement | null): void => {
    if (!target || !target.isConnected || !pendingFocusReturn || !isAlive() || state.open) return
    cancelFocusReturn()
    focusFrameId = requestAnimationFrame(() => {
      focusFrameId = undefined
      if (!isAlive() || state.open || !pendingFocusReturn) return
      pendingFocusReturn = false
      if (target.isConnected) target.focus({ preventScroll: true })
    })
  }

  const emit = (patch: Partial<DockStateSnapshot>): void => {
    if (!isAlive()) return
    const next: DockStateSnapshot = {
      open: patch.open ?? state.open,
      dockMounted: patch.dockMounted ?? state.dockMounted,
      conversationPhase:
        patch.conversationPhase !== undefined ? patch.conversationPhase : state.conversationPhase,
      localSessionId:
        'localSessionId' in patch ? patch.localSessionId : state.localSessionId,
    }
    if (
      next.open === state.open &&
      next.dockMounted === state.dockMounted &&
      next.conversationPhase === state.conversationPhase &&
      next.localSessionId === state.localSessionId
    ) {
      return
    }
    if (next.open) {
      pendingFocusReturn = false
      cancelFocusReturn()
    }
    state = next
    for (const listener of [...listeners]) {
      if (!isAlive()) break
      listener()
    }
  }

  const disposeDockMount = (): void => {
    const unmount = dockUnmount
    const mount = dockMount
    dockUnmount = undefined
    dockMount = undefined
    dockTriggerEl = null
    try {
      unmount?.()
    } finally {
      try {
        mount?.dispose()
      } catch {}
    }
  }

  const disposeOverlayMount = (): void => {
    const unmount = overlayUnmount
    const mount = overlayMount
    overlayUnmount = undefined
    overlayMount = undefined
    fabTriggerEl = null
    try {
      unmount?.()
    } finally {
      try {
        mount?.dispose()
      } catch {}
    }
  }

  const shouldUseRightSidebar = (): boolean => {
    if (!rightSidebar?.available) return false
    const mode = preferences.getSnapshot().overlayMode ?? 'auto'
    if (mode !== 'auto' && mode !== 'sidebar') return false
    if (groupBridge?.getSnapshot().activeRoomId) return true
    const session = sessionBridge.getSnapshot()
    return Boolean(
      session.hasSessionApi &&
        session.active &&
        !session.active.isBlank &&
        !session.active.isRemote &&
        isThreadId(session.active.id),
    )
  }

  const controller: DockController = {
    getSnapshot: () => state,
    subscribe(listener) {
      if (!isAlive()) return noop
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    toggle(): void {
      if (!isAlive()) return
      if (shouldUseRightSidebar()) {
        if (state.open) emit({ open: false, localSessionId: undefined })
        rightSidebar!.toggle()
        return
      }
      const nextOpen = !state.open
      if (!nextOpen) pendingFocusReturn = true
      emit({ open: nextOpen, localSessionId: nextOpen ? state.localSessionId : undefined })
      if (!nextOpen) queueFocusOn(dockTriggerEl ?? fabTriggerEl)
    },
    close(): void {
      if (!isAlive() || !state.open) return
      pendingFocusReturn = true
      emit({ open: false, localSessionId: undefined })
      queueFocusOn(dockTriggerEl ?? fabTriggerEl)
    },
    setLocalSession(id: string): void {
      if (!isAlive() || !isThreadId(id)) return
      const active = sessionBridge.getSnapshot().active
      const activeId = active && !active.isBlank && isThreadId(active.id) ? active.id : undefined
      emit({ localSessionId: id === activeId ? undefined : id })
    },
    registerDockTrigger(element: HTMLButtonElement | null): void {
      dockTriggerEl = element
    },
    registerFabTrigger(element: HTMLButtonElement | null): void {
      fabTriggerEl = element
    },
    fulfillPendingFocus(element: HTMLButtonElement | null): void {
      if (!pendingFocusReturn || !element) return
      queueFocusOn(element)
    },
  }

  const reconcile = (): void => {
    scheduled = false
    if (!isAlive() || reconciling) return
    reconciling = true
    try {
      const conversationEl = document.querySelector<HTMLElement>('[data-cx-region="conversation"]')
      const phase = conversationEl?.getAttribute('data-phase') ?? null
      const session = sessionBridge.getSnapshot()
      const visible = triggerVisibility(
        session.hasSessionApi,
        session.active?.id,
        session.active?.isBlank ?? false,
        session.active?.isRemote ?? false,
        phase,
      )

      if (
        overlayMount &&
        (!overlayMount.container.isConnected ||
          overlayMount.container.parentElement !== conversationEl)
      ) {
        disposeOverlayMount()
      }
      if (!conversationEl) {
        if (dockMount) disposeDockMount()
        pendingFocusReturn = false
        cancelFocusReturn()
        emit({ open: false, dockMounted: false, conversationPhase: null, localSessionId: undefined })
        return
      }
      if (!overlayMount) {
        let mounted: WebExtensionMount | undefined
        try {
          mounted = api.dom?.mount('conversation')
        } catch {
          mounted = undefined
        }
        if (mounted && !isAlive()) {
          try {
            mounted.dispose()
          } catch {}
          return
        }
        if (mounted) {
          mounted.container.style.position = 'absolute'
          mounted.container.style.inset = '0'
          mounted.container.style.zIndex = '30'
          mounted.container.style.pointerEvents = 'none'
          mounted.container.style.overflow = 'hidden'
          overlayMount = mounted
          try {
            overlayUnmount = shadowManager.mount(
              mounted.container,
              api.signal,
              <ConversationOverlayLayer
                controller={controller}
                sessionBridge={sessionBridge}
                preferences={preferences}
                viewCtx={viewCtx}
                languageAction={languageAction}
              />,
              'overlay',
            )
          } catch {
            disposeOverlayMount()
          }
        }
      }

      const dockEl = visible
        ? conversationEl.querySelector<HTMLElement>('[data-cx-region="composer-dock"]')
        : null
      if (
        dockMount &&
        (!dockEl || !dockMount.container.isConnected || dockMount.container.parentElement !== dockEl)
      ) {
        disposeDockMount()
      }
      if (dockEl && !dockMount) {
        let mounted: WebExtensionMount | undefined
        try {
          mounted = api.dom?.mount('composer-dock')
        } catch {
          mounted = undefined
        }
        if (mounted && !isAlive()) {
          try {
            mounted.dispose()
          } catch {}
          return
        }
        if (mounted) {
          mounted.container.style.display = 'inline-flex'
          mounted.container.style.alignItems = 'center'
          mounted.container.style.flex = 'none'
          dockMount = mounted
          try {
            dockUnmount = shadowManager.mount(
              mounted.container,
              api.signal,
              <DockTriggerPill
                controller={controller}
                sessionBridge={sessionBridge}
                preferences={preferences}
              />,
              'inline',
            )
          } catch {
            disposeDockMount()
          }
        }
      }

      const shouldAutoCloseForPhase =
        !session.hasSessionApi && (phase === 'hero' || phase === 'settling')
      if (shouldAutoCloseForPhase) {
        pendingFocusReturn = false
        cancelFocusReturn()
      }
      emit({
        ...(shouldAutoCloseForPhase ? { open: false, localSessionId: undefined } : {}),
        dockMounted: Boolean(dockMount),
        conversationPhase: phase,
      })
    } finally {
      observer?.takeRecords()
      reconciling = false
    }
  }

  const scheduleReconcile = (): void => {
    if (scheduled || !isAlive()) return
    if (domFrameId !== undefined) {
      cancelAnimationFrame(domFrameId)
      domFrameId = undefined
    }
    scheduled = true
    queueMicrotask(reconcile)
  }

  const scheduleDomReconcile = (): void => {
    if (scheduled || domFrameId !== undefined || !isAlive()) return
    if (typeof requestAnimationFrame === 'function') {
      domFrameId = requestAnimationFrame(() => {
        domFrameId = undefined
        reconcile()
      })
    } else {
      scheduleReconcile()
    }
  }

  const stopSession = sessionBridge.subscribe(() => {
    if (!isAlive()) return
    const next = sessionBridge.getSnapshot().active
    const nextId = next && !next.isBlank && isThreadId(next.id) ? next.id : undefined
    if (nextId === undefined) {
      if (next === null && sessionBridge.hasPendingNavigate()) {
        scheduleReconcile()
        return
      }
      pendingFocusReturn = false
      cancelFocusReturn()
      emit({ open: false, localSessionId: undefined })
    } else if (previousSessionId !== undefined && nextId !== previousSessionId) {
      if (sessionBridge.consumePendingNavigate(nextId)) {
        emit({ localSessionId: undefined })
      } else {
        pendingFocusReturn = false
        cancelFocusReturn()
        emit({ open: false, localSessionId: undefined })
      }
    }
    previousSessionId = nextId
    scheduleReconcile()
  })

  const observer =
    typeof MutationObserver !== 'undefined'
      ? new MutationObserver((records) => {
          if (reconciling || !isAlive()) return
          const owned = new Set<HTMLElement>()
          if (overlayMount) owned.add(overlayMount.container)
          if (dockMount) owned.add(dockMount.container)
          if (records.every((record) => isIrrelevantMutation(record, owned, extensionId))) return
          scheduleDomReconcile()
        })
      : undefined

  const onGlobalKeyDown = (event: KeyboardEvent): void => {
    if (
      !isAlive() ||
      event.defaultPrevented ||
      !event.altKey ||
      !event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.code !== 'KeyI'
    ) {
      return
    }
    if (isEditableEventTarget(event)) return
    const inGroupWithSidebar = Boolean(
      groupBridge?.getSnapshot().activeRoomId && rightSidebar?.available,
    )
    const session = sessionBridge.getSnapshot()
    if (
      !inGroupWithSidebar &&
      !triggerVisibility(
        session.hasSessionApi,
        session.active?.id,
        session.active?.isBlank ?? false,
        session.active?.isRemote ?? false,
        state.conversationPhase,
      )
    ) {
      return
    }
    event.preventDefault()
    controller.toggle()
  }
  document.addEventListener('keydown', onGlobalKeyDown)

  const observeTarget = document.body ?? document.documentElement
  if (observeTarget) {
    observer?.observe(observeTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-phase', 'data-cx-region'],
    })
  }

  reconcile()

  return (): void => {
    if (disposed) return
    disposed = true
    pendingFocusReturn = false
    cancelFocusReturn()
    if (domFrameId !== undefined) {
      cancelAnimationFrame(domFrameId)
      domFrameId = undefined
    }
    document.removeEventListener('keydown', onGlobalKeyDown)
    observer?.disconnect()
    stopSession()
    listeners.clear()
    dockTriggerEl = null
    fabTriggerEl = null
    disposeDockMount()
    disposeOverlayMount()
  }
}
