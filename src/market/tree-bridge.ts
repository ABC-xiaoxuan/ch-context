import type { ThreadTreeSnapshot } from '../codexhost/relationships.ts'
import type { WebExtensionApi } from './types.ts'

export interface ThreadTreeBridge {
  getSnapshot(): ThreadTreeSnapshot | null
  subscribe(listener: () => void): () => void
  dispose(): void
}

const noop = (): void => undefined

export function createThreadTreeBridge(api: WebExtensionApi): ThreadTreeBridge {
  const watchTree = api.threads?.watchTree
  let disposed = false
  let snapshot: ThreadTreeSnapshot | null = null
  let stopWatch: (() => void) | undefined
  const listeners = new Set<() => void>()

  const isAlive = (): boolean => !disposed && !api.signal.aborted

  const detach = (): void => {
    const stop = stopWatch
    stopWatch = undefined
    try {
      stop?.()
    } catch {}
  }

  const ensureWatching = (): void => {
    if (stopWatch !== undefined || typeof watchTree !== 'function' || !isAlive()) return
    try {
      stopWatch = watchTree((next) => {
        if (!isAlive()) return
        snapshot = next
        for (const listener of [...listeners]) {
          if (!isAlive()) break
          listener()
        }
      })
    } catch {
      stopWatch = undefined
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (!isAlive() || typeof watchTree !== 'function') return noop
      listeners.add(listener)
      ensureWatching()
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) detach()
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      listeners.clear()
      detach()
      snapshot = null
    },
  }
}
