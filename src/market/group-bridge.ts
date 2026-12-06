import { isGroupRoomId } from '../codexhost/groups.ts'
import type { WebExtensionApi } from './types.ts'

export interface GroupPageSnapshot {
  readonly inGroupPage: boolean
  readonly activeRoomId: string | null
}

export interface GroupPageBridge {
  getSnapshot(): GroupPageSnapshot
  subscribe(listener: () => void): () => void
  dispose(): void
}

const noop = (): void => undefined

function readGroupPageState(doc: Document | undefined): GroupPageSnapshot {
  if (!doc) return { inGroupPage: false, activeRoomId: null }
  const node = doc.querySelector<HTMLElement>('[data-group-chat-page]')
  if (!node) return { inGroupPage: false, activeRoomId: null }
  const rawId = node.getAttribute('data-group-chat-page')?.trim() ?? ''
  return {
    inGroupPage: true,
    activeRoomId: isGroupRoomId(rawId) ? rawId : null,
  }
}

export function createGroupPageBridge(api: WebExtensionApi): GroupPageBridge {
  const doc = typeof document === 'undefined' ? undefined : document
  let disposed = false
  let snapshot: GroupPageSnapshot = readGroupPageState(doc)
  const listeners = new Set<() => void>()
  let scheduled = false

  const isAlive = (): boolean => !disposed && !api.signal.aborted

  const refresh = (): void => {
    scheduled = false
    if (!isAlive()) return
    const next = readGroupPageState(doc)
    if (next.inGroupPage === snapshot.inGroupPage && next.activeRoomId === snapshot.activeRoomId) {
      return
    }
    snapshot = next
    for (const listener of [...listeners]) {
      if (!isAlive()) break
      try {
        listener()
      } catch {}
    }
  }

  const schedule = (): void => {
    if (scheduled || !isAlive()) return
    scheduled = true
    queueMicrotask(refresh)
  }

  const observer =
    doc && typeof MutationObserver !== 'undefined' ? new MutationObserver(schedule) : undefined
  if (observer && doc?.body) {
    observer.observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-group-chat-page'],
    })
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    observer?.disconnect()
    listeners.clear()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void): () => void {
      if (!isAlive()) return noop
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose,
  }
}
