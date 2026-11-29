import { isThreadId } from '../codexhost/model.ts'
import type { WebExtensionActiveSession, WebExtensionApi } from './types.ts'

export interface SessionBridgeSnapshot {
  readonly hasSessionApi: boolean
  readonly active: WebExtensionActiveSession | null
  readonly lastThreadId: string | undefined
}

export interface SessionBridge {
  getSnapshot(): SessionBridgeSnapshot
  subscribe(listener: () => void): () => void
  getCurrentKeySnapshot(): { readonly key: string | undefined }
  openThread(threadId: string, onFallback?: () => void): boolean
  hasPendingNavigate(): boolean
  consumePendingNavigate(threadId: string): boolean
  dispose(): void
}

const noop = (): void => undefined

function sessionEquals(
  left: WebExtensionActiveSession | null,
  right: WebExtensionActiveSession | null,
): boolean {
  if (left === right) return true
  if (left === null || right === null) return false
  return (
    left.id === right.id &&
    left.title === right.title &&
    left.cwd === right.cwd &&
    left.workspaceId === right.workspaceId &&
    left.isBlank === right.isBlank &&
    left.isRemote === right.isRemote &&
    left.running === right.running
  )
}

function nextLastThreadId(
  current: string | undefined,
  session: WebExtensionActiveSession | null,
): string | undefined {
  if (session === null) return current
  if (session.isBlank) return undefined
  return isThreadId(session.id) ? session.id : current
}

export function createSessionBridge(api: WebExtensionApi): SessionBridge {
  let hasSessionApi =
    typeof api.session?.getActive === 'function' && typeof api.session?.onChange === 'function'
  let disposed = false
  let activeSession: WebExtensionActiveSession | null = null
  let lastThreadId: string | undefined
  let snapshot: SessionBridgeSnapshot = {
    hasSessionApi: false,
    active: null,
    lastThreadId: undefined,
  }
  let currentKeySnapshot: { readonly key: string | undefined } = { key: undefined }
  let pendingNavigateId: string | undefined
  let pendingNavigateTimer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()

  const isAlive = (): boolean => !disposed && !api.signal.aborted

  const clearPendingNavigate = (): void => {
    pendingNavigateId = undefined
    if (pendingNavigateTimer !== undefined) {
      clearTimeout(pendingNavigateTimer)
      pendingNavigateTimer = undefined
    }
  }

  const notifyListeners = (): void => {
    for (const listener of [...listeners]) {
      if (!isAlive()) break
      listener()
    }
  }

  const applySession = (next: WebExtensionActiveSession | null): void => {
    if (!isAlive()) return
    const nextLast = nextLastThreadId(lastThreadId, next)
    if (sessionEquals(activeSession, next) && lastThreadId === nextLast) return
    activeSession = next
    if (lastThreadId !== nextLast) {
      lastThreadId = nextLast
      currentKeySnapshot = { key: lastThreadId }
    }
    snapshot = {
      hasSessionApi,
      active: activeSession,
      lastThreadId,
    }
    notifyListeners()
  }

  let stopSession = noop
  if (hasSessionApi && !api.signal.aborted) {
    try {
      stopSession = api.session!.onChange(applySession)
      try {
        activeSession = api.session!.getActive()
      } catch {
        activeSession = null
      }
      lastThreadId = nextLastThreadId(undefined, activeSession)
      currentKeySnapshot = { key: lastThreadId }
      snapshot = {
        hasSessionApi,
        active: activeSession,
        lastThreadId,
      }
    } catch {
      hasSessionApi = false
      activeSession = null
      lastThreadId = undefined
      stopSession = noop
      snapshot = {
        hasSessionApi: false,
        active: null,
        lastThreadId: undefined,
      }
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (!isAlive()) return noop
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getCurrentKeySnapshot: () => currentKeySnapshot,
    openThread(threadId: string, onFallback?: () => void): boolean {
      if (!isAlive() || !isThreadId(threadId) || typeof api.navigate?.openThread !== 'function') {
        return false
      }
      clearPendingNavigate()
      pendingNavigateId = threadId
      pendingNavigateTimer = setTimeout(() => {
        if (pendingNavigateId !== threadId) return
        pendingNavigateId = undefined
        pendingNavigateTimer = undefined
        if (isAlive() && activeSession === null) notifyListeners()
      }, 5000)
      try {
        void Promise.resolve(api.navigate.openThread(threadId)).catch(() => {
          if (pendingNavigateId === threadId) clearPendingNavigate()
          if (isAlive()) onFallback?.()
        })
        return true
      } catch {
        clearPendingNavigate()
        return false
      }
    },
    hasPendingNavigate: () => pendingNavigateId !== undefined,
    consumePendingNavigate(threadId: string): boolean {
      if (pendingNavigateId !== threadId) return false
      clearPendingNavigate()
      return true
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      clearPendingNavigate()
      listeners.clear()
      try {
        stopSession()
      } catch {}
    },
  }
}
