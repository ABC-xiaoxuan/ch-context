import { recordOf } from './model.ts'

const INVALIDATION_METHODS = new Set([
  'codexhost/thread/usage/updated',
  'thread/tokenUsage/updated',
  'thread/updated',
  'turn/completed',
])

const SHARED_CHANNEL_NAME = 'ch-context:client-events:v1'
const INITIAL_BACKOFF_MS = 1_000
const MAX_BACKOFF_MS = 15_000

interface EventCursor {
  epoch: string
  sequence: number
}

interface UsageSubscriber {
  threadId: string
  invalidate: () => void
  connected: (value: boolean) => void
}

interface GroupSubscriber {
  roomId?: string
  invalidate: (roomId?: string) => void
  connected?: (value: boolean) => void
}

type SharedBroadcast =
  | { type: 'changed'; threadId?: string; method: string }
  | { type: 'groups-changed'; roomId?: string }
  | { type: 'reset' }
  | { type: 'status'; connected: boolean }

function parseCursor(value: unknown): EventCursor | undefined {
  const raw = recordOf(value)
  if (!raw) return undefined
  if (
    typeof raw.epoch === 'string' &&
    raw.epoch.length > 0 &&
    typeof raw.sequence === 'number' &&
    Number.isSafeInteger(raw.sequence) &&
    raw.sequence >= 0
  ) {
    return { epoch: raw.epoch, sequence: raw.sequence }
  }
  return undefined
}

function parseEventLine(rawLine: string): unknown {
  const trimmed = rawLine.trim()
  if (!trimmed || trimmed.startsWith(':')) return undefined
  const payload = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed
  if (!payload) return undefined
  try {
    return JSON.parse(payload)
  } catch {
    return undefined
  }
}

export function isUsageInvalidation(value: unknown, threadId: string): boolean {
  const event = recordOf(value)
  if (event?.type !== 'changed') return false
  if (typeof event.threadId === 'string' && event.threadId !== threadId) return false
  return typeof event.method === 'string' && INVALIDATION_METHODS.has(event.method)
}

export function isGroupInvalidation(value: unknown, roomId?: string): boolean {
  const event = recordOf(value)
  if (event?.type !== 'groups-changed') return false
  if (roomId && typeof event.roomId === 'string' && event.roomId !== roomId) return false
  return true
}

function eventsUrl(cursor?: EventCursor, withGroups = false): string {
  const params: string[] = []
  if (withGroups) params.push('groupRoomsV1=1')
  if (cursor) {
    params.push(`epoch=${encodeURIComponent(cursor.epoch)}`)
    params.push(`after=${encodeURIComponent(String(cursor.sequence))}`)
  }
  return params.length > 0 ? `api/ch/v1/events?${params.join('&')}` : 'api/ch/v1/events'
}

function canCoordinateTabs(): boolean {
  return (
    typeof BroadcastChannel === 'function' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.locks?.request === 'function'
  )
}

interface SharedStreamHandle {
  subscribe(sub: UsageSubscriber): () => void
  subscribeGroup(sub: GroupSubscriber): () => void
}

let activeSharedStream: SharedStreamHandle | undefined

function createSharedUsageStream(onEmpty: () => void): SharedStreamHandle {
  const subscribers = new Set<UsageSubscriber>()
  const groupSubscribers = new Set<GroupSubscriber>()
  const doc = typeof document === 'undefined' ? undefined : document
  const crossTab = canCoordinateTabs()
  const channel = crossTab ? new BroadcastChannel(SHARED_CHANNEL_NAME) : undefined

  let disposed = false
  let isLeader = false
  let hasConnectedOnce = false
  let lastConnected = false
  let useGroupCapability = true
  let cursor: EventCursor | undefined
  let streamAbort: AbortController | undefined
  let lockAbort: AbortController | undefined
  let releaseLock: (() => void) | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0

  const broadcast = (message: SharedBroadcast): void => {
    if (!channel) return
    try {
      channel.postMessage(message)
    } catch {}
  }

  const notifyStatus = (value: boolean, propagate: boolean): void => {
    if (disposed) return
    lastConnected = value
    for (const sub of [...subscribers]) {
      try {
        sub.connected(value)
      } catch {}
    }
    for (const sub of [...groupSubscribers]) {
      try {
        sub.connected?.(value)
      } catch {}
    }
    if (propagate) broadcast({ type: 'status', connected: value })
  }

  const notifyGroupsChanged = (roomId: string | undefined, propagate: boolean): void => {
    if (disposed) return
    for (const sub of [...groupSubscribers]) {
      if (sub.roomId && roomId && sub.roomId !== roomId) continue
      try {
        sub.invalidate(roomId)
      } catch {}
    }
    if (propagate) {
      broadcast(roomId ? { type: 'groups-changed', roomId } : { type: 'groups-changed' })
    }
  }

  const notifyChanged = (
    payload: { type: 'changed'; threadId?: string; method: string },
    propagate: boolean,
  ): void => {
    if (disposed) return
    for (const sub of [...subscribers]) {
      if (isUsageInvalidation(payload, sub.threadId)) {
        try {
          sub.invalidate()
        } catch {}
      }
    }
    if (propagate) broadcast(payload)
  }

  const notifyReset = (propagate: boolean): void => {
    if (disposed) return
    for (const sub of [...subscribers]) {
      try {
        sub.invalidate()
      } catch {}
    }
    for (const sub of [...groupSubscribers]) {
      try {
        sub.invalidate(undefined)
      } catch {}
    }
    if (propagate) broadcast({ type: 'reset' })
  }

  const clearRetry = (): void => {
    if (retryTimer !== undefined) {
      clearTimeout(retryTimer)
      retryTimer = undefined
    }
  }

  const abortStream = (): void => {
    streamAbort?.abort()
    streamAbort = undefined
  }

  const scheduleRetry = (): void => {
    clearRetry()
    if (disposed || !isLeader || doc?.visibilityState === 'hidden') return
    const delay = Math.min(MAX_BACKOFF_MS, INITIAL_BACKOFF_MS * 2 ** attempt++)
    retryTimer = setTimeout(() => {
      retryTimer = undefined
      void connect()
    }, delay)
  }

  const connect = async (): Promise<void> => {
    if (disposed || !isLeader || doc?.visibilityState === 'hidden') return
    abortStream()
    const controller = new AbortController()
    streamAbort = controller
    try {
      let response: Response
      try {
        response = await fetch(eventsUrl(cursor, useGroupCapability), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/x-ndjson' },
          signal: controller.signal,
        })
      } catch (err) {
        if (!useGroupCapability || disposed || controller.signal.aborted) throw err
        useGroupCapability = false
        response = await fetch(eventsUrl(cursor, false), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/x-ndjson' },
          signal: controller.signal,
        })
      }
      if ((!response.ok || response.body === null) && useGroupCapability && !controller.signal.aborted) {
        useGroupCapability = false
        response = await fetch(eventsUrl(cursor, false), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/x-ndjson' },
          signal: controller.signal,
        })
      }
      if (!response.ok || response.body === null) throw new Error('Events unavailable')
      if (disposed || !isLeader || controller.signal.aborted) return
      attempt = 0
      notifyStatus(true, true)
      if (hasConnectedOnce) notifyReset(true)
      hasConnectedOnce = true

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      try {
        while (!disposed && isLeader && !controller.signal.aborted) {
          const chunk = await reader.read()
          if (chunk.done) break
          pending += decoder.decode(chunk.value, { stream: true })
          if (pending.length > 1024 * 1024) throw new Error('Event frame too large')
          let start = 0
          let newline: number
          while ((newline = pending.indexOf('\n', start)) !== -1) {
            const parsed = parseEventLine(pending.slice(start, newline))
            start = newline + 1
            const event = recordOf(parsed)
            if (!event) continue
            const nextCursor = parseCursor(event.cursor)
            if (nextCursor) cursor = nextCursor
            if (event.type === 'hello' && event.reset === true) {
              notifyReset(true)
            } else if (event.type === 'groups-changed') {
              notifyGroupsChanged(
                typeof event.roomId === 'string' && event.roomId.length > 0
                  ? event.roomId
                  : undefined,
                true,
              )
            } else if (event.type === 'changed' && typeof event.method === 'string') {
              notifyChanged(
                {
                  type: 'changed',
                  method: event.method,
                  ...(typeof event.threadId === 'string' ? { threadId: event.threadId } : {}),
                },
                true,
              )
            }
          }
          if (start > 0) pending = pending.slice(start)
        }
      } finally {
        await reader.cancel().catch(() => undefined)
        reader.releaseLock()
      }
    } catch {
      if (disposed || controller.signal.aborted) return
    } finally {
      if (streamAbort === controller) streamAbort = undefined
    }
    if (disposed || !isLeader || controller.signal.aborted) return
    notifyStatus(false, true)
    scheduleRetry()
  }

  const stopLeadership = (): void => {
    isLeader = false
    clearRetry()
    abortStream()
    lockAbort?.abort()
    lockAbort = undefined
    const release = releaseLock
    releaseLock = undefined
    release?.()
  }

  const startLeadership = (): void => {
    if (disposed || doc?.visibilityState === 'hidden') return
    if (!crossTab) {
      if (isLeader) return
      isLeader = true
      attempt = 0
      void connect()
      return
    }
    if (isLeader || lockAbort !== undefined) return
    const controller = new AbortController()
    lockAbort = controller
    void navigator.locks
      .request(SHARED_CHANNEL_NAME, { signal: controller.signal }, async () => {
        if (disposed || controller.signal.aborted || doc?.visibilityState === 'hidden') return
        isLeader = true
        attempt = 0
        await new Promise<void>((resolve) => {
          releaseLock = resolve
          if (hasConnectedOnce) notifyReset(false)
          void connect()
        })
      })
      .catch(() => undefined)
      .finally(() => {
        if (lockAbort === controller) lockAbort = undefined
      })
  }

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (disposed || isLeader) return
    const data = recordOf(event.data)
    if (!data) return
    if (data.type === 'changed' && typeof data.method === 'string') {
      notifyChanged(
        {
          type: 'changed',
          method: data.method,
          ...(typeof data.threadId === 'string' ? { threadId: data.threadId } : {}),
        },
        false,
      )
    } else if (data.type === 'groups-changed') {
      notifyGroupsChanged(
        typeof data.roomId === 'string' && data.roomId.length > 0 ? data.roomId : undefined,
        false,
      )
    } else if (data.type === 'reset') {
      notifyReset(false)
    } else if (data.type === 'status' && typeof data.connected === 'boolean') {
      notifyStatus(data.connected, false)
    }
  }
  channel?.addEventListener('message', onMessage)

  const onVisibilityChange = (): void => {
    if (disposed) return
    if (doc?.visibilityState === 'hidden') {
      stopLeadership()
      return
    }
    notifyReset(false)
    startLeadership()
  }
  doc?.addEventListener('visibilitychange', onVisibilityChange)

  startLeadership()

  const destroy = (): void => {
    if (disposed) return
    disposed = true
    stopLeadership()
    doc?.removeEventListener('visibilitychange', onVisibilityChange)
    channel?.removeEventListener('message', onMessage)
    channel?.close()
    subscribers.clear()
    groupSubscribers.clear()
    onEmpty()
  }

  return {
    subscribe(sub: UsageSubscriber): () => void {
      if (disposed) return () => undefined
      subscribers.add(sub)
      if (lastConnected) {
        try {
          sub.connected(true)
        } catch {}
      }
      return () => {
        subscribers.delete(sub)
        if (subscribers.size === 0 && groupSubscribers.size === 0) destroy()
      }
    },
    subscribeGroup(sub: GroupSubscriber): () => void {
      if (disposed) return () => undefined
      groupSubscribers.add(sub)
      if (lastConnected) {
        try {
          sub.connected?.(true)
        } catch {}
      }
      return () => {
        groupSubscribers.delete(sub)
        if (subscribers.size === 0 && groupSubscribers.size === 0) destroy()
      }
    },
  }
}

function observeDirectUsageChanges(
  threadId: string,
  invalidate: () => void,
  connected: (value: boolean) => void,
  fetcher: typeof fetch,
): () => void {
  const lifetime = new AbortController()
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let cursor: EventCursor | undefined
  const connect = async (): Promise<void> => {
    try {
      const response = await fetcher(eventsUrl(cursor), {
        credentials: 'same-origin',
        signal: lifetime.signal,
      })
      if (!response.ok || response.body === null) throw new Error('Events unavailable')
      if (lifetime.signal.aborted) return
      connected(true)
      attempt = 0
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      try {
        while (!lifetime.signal.aborted) {
          const chunk = await reader.read()
          if (chunk.done) break
          pending += decoder.decode(chunk.value, { stream: true })
          if (pending.length > 1024 * 1024) throw new Error('Event frame too large')
          let start = 0
          let newline: number
          while ((newline = pending.indexOf('\n', start)) !== -1) {
            const parsed = parseEventLine(pending.slice(start, newline))
            start = newline + 1
            const event = recordOf(parsed)
            if (!event) continue
            const nextCursor = parseCursor(event.cursor)
            if (nextCursor) cursor = nextCursor
            if ((event.type === 'hello' && event.reset === true) || isUsageInvalidation(event, threadId))
              invalidate()
          }
          if (start > 0) pending = pending.slice(start)
        }
      } finally {
        await reader.cancel().catch(() => undefined)
        reader.releaseLock()
      }
    } catch {
      if (lifetime.signal.aborted) return
    }
    if (lifetime.signal.aborted) return
    connected(false)
    retryTimer = setTimeout(
      () => {
        void connect()
      },
      Math.min(MAX_BACKOFF_MS, INITIAL_BACKOFF_MS * 2 ** attempt++),
    )
  }
  void connect()
  return () => {
    lifetime.abort()
    if (retryTimer !== undefined) clearTimeout(retryTimer)
  }
}

function observeDirectGroupChanges(
  roomId: string | undefined,
  invalidate: (changedRoomId?: string) => void,
  connected: ((value: boolean) => void) | undefined,
  fetcher: typeof fetch,
): () => void {
  const lifetime = new AbortController()
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let cursor: EventCursor | undefined
  const connect = async (): Promise<void> => {
    try {
      const response = await fetcher(eventsUrl(cursor, true), {
        credentials: 'same-origin',
        signal: lifetime.signal,
      })
      if (!response.ok || response.body === null) throw new Error('Events unavailable')
      if (lifetime.signal.aborted) return
      connected?.(true)
      attempt = 0
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      try {
        while (!lifetime.signal.aborted) {
          const chunk = await reader.read()
          if (chunk.done) break
          pending += decoder.decode(chunk.value, { stream: true })
          if (pending.length > 1024 * 1024) throw new Error('Event frame too large')
          let start = 0
          let newline: number
          while ((newline = pending.indexOf('\n', start)) !== -1) {
            const parsed = parseEventLine(pending.slice(start, newline))
            start = newline + 1
            const event = recordOf(parsed)
            if (!event) continue
            const nextCursor = parseCursor(event.cursor)
            if (nextCursor) cursor = nextCursor
            if (event.type === 'hello' && event.reset === true) {
              invalidate(undefined)
            } else if (isGroupInvalidation(event, roomId)) {
              invalidate(typeof event.roomId === 'string' ? event.roomId : undefined)
            }
          }
          if (start > 0) pending = pending.slice(start)
        }
      } finally {
        await reader.cancel().catch(() => undefined)
        reader.releaseLock()
      }
    } catch {
      if (lifetime.signal.aborted) return
    }
    if (lifetime.signal.aborted) return
    connected?.(false)
    retryTimer = setTimeout(
      () => {
        void connect()
      },
      Math.min(MAX_BACKOFF_MS, INITIAL_BACKOFF_MS * 2 ** attempt++),
    )
  }
  void connect()
  return () => {
    lifetime.abort()
    if (retryTimer !== undefined) clearTimeout(retryTimer)
  }
}

export function observeUsageChanges(
  threadId: string,
  invalidate: () => void,
  connected: (value: boolean) => void,
  fetcher?: typeof fetch,
): () => void {
  if (fetcher !== undefined) {
    return observeDirectUsageChanges(threadId, invalidate, connected, fetcher)
  }
  if (activeSharedStream === undefined) {
    activeSharedStream = createSharedUsageStream(() => {
      activeSharedStream = undefined
    })
  }
  return activeSharedStream.subscribe({ threadId, invalidate, connected })
}

export function observeGroupChanges(
  roomId: string | undefined,
  invalidate: (changedRoomId?: string) => void,
  connected?: (value: boolean) => void,
  fetcher?: typeof fetch,
): () => void {
  if (fetcher !== undefined) {
    return observeDirectGroupChanges(roomId, invalidate, connected, fetcher)
  }
  if (activeSharedStream === undefined) {
    activeSharedStream = createSharedUsageStream(() => {
      activeSharedStream = undefined
    })
  }
  return activeSharedStream.subscribeGroup({
    ...(roomId ? { roomId } : {}),
    invalidate,
    ...(connected ? { connected } : {}),
  })
}
