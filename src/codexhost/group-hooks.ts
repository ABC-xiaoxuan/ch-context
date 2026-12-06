import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CodexHostClient } from './api.ts'
import {
  activeGroupMembers,
  isLocalInspectableMember,
  type GroupMemorySnapshot,
  type GroupMessage,
  type GroupRoom,
} from './groups.ts'
import { usageInspectionOf, type Usage } from './model.ts'
import { observeGroupChanges, observeUsageChanges } from './realtime.ts'
import { publishThreadUsage } from './sample-store.ts'

const client = new CodexHostClient()
const MEMBER_USAGE_CONCURRENCY = 4
const GROUP_INITIAL_LIMIT = 60

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export interface GroupRoomsState {
  rooms: GroupRoom[]
  supported: boolean
  loading: boolean
  error: string | null
}

export function useGroupRooms(enabled: boolean, revision: number): GroupRoomsState {
  const [liveRevision, setLiveRevision] = useState(0)
  const [state, setState] = useState<GroupRoomsState>({
    rooms: [],
    supported: true,
    loading: false,
    error: null,
  })

  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (): void => {
      if (timer !== undefined) return
      timer = setTimeout(() => {
        timer = undefined
        setLiveRevision((value) => value + 1)
      }, 220)
    }
    const stop = observeGroupChanges(undefined, schedule)
    return () => {
      stop()
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    setState((previous) => ({ ...previous, loading: true, error: null }))
    void client
      .listGroupRooms(controller.signal)
      .then((rooms) => {
        if (controller.signal.aborted) return
        if (rooms === null) {
          setState({ rooms: [], supported: false, loading: false, error: null })
          return
        }
        setState({ rooms, supported: true, loading: false, error: null })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        setState((previous) => ({
          ...previous,
          loading: false,
          error: errorMessage(error),
        }))
      })
    return () => controller.abort()
  }, [enabled, revision, liveRevision])

  return state
}

export interface GroupRoomDetailState {
  room: GroupRoom | null
  messages: GroupMessage[]
  hasMore: boolean
  memory: GroupMemorySnapshot | null
  memoryLoading: boolean
  loading: boolean
  loadingOlder: boolean
  connected: boolean
  error: string | null
  loadEarlier: () => void
}

export function useGroupRoomDetail(
  roomId: string | undefined,
  enabled: boolean,
  revision: number,
): GroupRoomDetailState {
  const [liveRevision, setLiveRevision] = useState(0)
  const [connected, setConnected] = useState(false)
  const [room, setRoom] = useState<GroupRoom | null>(null)
  const [messages, setMessages] = useState<GroupMessage[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [memory, setMemory] = useState<GroupMemorySnapshot | null>(null)
  const [memoryLoading, setMemoryLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const olderAbortRef = useRef<AbortController | null>(null)
  const olderMessagesRef = useRef<GroupMessage[]>([])

  useEffect(() => {
    olderAbortRef.current?.abort()
    olderAbortRef.current = null
    olderMessagesRef.current = []
    setRoom(null)
    setMessages([])
    setHasMore(false)
    setMemory(null)
    setMemoryLoading(false)
    setLoadingOlder(false)
    setError(null)
  }, [roomId])

  useEffect(() => {
    if (!enabled || !roomId) {
      setConnected(false)
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (): void => {
      if (timer !== undefined) return
      timer = setTimeout(() => {
        timer = undefined
        setLiveRevision((value) => value + 1)
      }, 180)
    }
    const stop = observeGroupChanges(roomId, schedule, setConnected)
    return () => {
      stop()
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [enabled, roomId])

  useEffect(() => {
    if (!enabled || !roomId) return
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void client
      .getGroupRoom(roomId, controller.signal, { limit: GROUP_INITIAL_LIMIT })
      .then((detail) => {
        if (controller.signal.aborted) return
        if (!detail) {
          setRoom(null)
          setMessages([])
          setHasMore(false)
          setLoading(false)
          return
        }
        setRoom(detail.room)
        const earliestLatestSeq = detail.messages[0]?.seq ?? Infinity
        const retainedOlder = olderMessagesRef.current.filter((item) => item.seq < earliestLatestSeq)
        const merged = retainedOlder.length > 0 ? [...retainedOlder, ...detail.messages] : detail.messages
        setMessages(merged)
        setHasMore((prev) => (retainedOlder.length > 0 ? prev : detail.hasMore))
        setLoading(false)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setLoading(false)
        setError(errorMessage(err))
      })
    return () => controller.abort()
  }, [enabled, roomId, revision, liveRevision])

  const memoryVersion = room?.memoryVersion ?? 0
  const memoryAllowed =
    room !== null && (!room.remote || room.remote.sharedMemory === true) && memoryVersion > 0

  useEffect(() => {
    if (!enabled || !roomId || !memoryAllowed) {
      setMemory(null)
      setMemoryLoading(false)
      return
    }
    const controller = new AbortController()
    setMemoryLoading(true)
    void client
      .readGroupMemory(roomId, controller.signal)
      .then((snapshot) => {
        if (controller.signal.aborted) return
        setMemory(snapshot)
        setMemoryLoading(false)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setMemoryLoading(false)
      })
    return () => controller.abort()
  }, [enabled, roomId, memoryAllowed, memoryVersion, revision])

  const loadEarlier = useCallback((): void => {
    if (!roomId || !hasMore || loadingOlder || messages.length === 0) return
    const beforeSeq = messages[0]?.seq
    if (!beforeSeq || beforeSeq <= 1) return
    olderAbortRef.current?.abort()
    const controller = new AbortController()
    olderAbortRef.current = controller
    setLoadingOlder(true)
    void client
      .getGroupRoom(roomId, controller.signal, { limit: GROUP_INITIAL_LIMIT, beforeSeq })
      .then((detail) => {
        if (controller.signal.aborted) return
        if (detail && detail.messages.length > 0) {
          setMessages((previous) => {
            const firstSeq = previous[0]?.seq ?? Infinity
            const fresh = detail.messages.filter((item) => item.seq < firstSeq)
            const next = [...fresh, ...previous]
            olderMessagesRef.current = next
            return next
          })
          setHasMore(detail.hasMore)
        } else {
          setHasMore(false)
        }
        setLoadingOlder(false)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setLoadingOlder(false)
      })
  }, [roomId, hasMore, loadingOlder, messages])

  useEffect(() => () => olderAbortRef.current?.abort(), [])

  return {
    room,
    messages,
    hasMore,
    memory,
    memoryLoading,
    loading,
    loadingOlder,
    connected,
    error,
    loadEarlier,
  }
}

export interface GroupMembersUsageState {
  byThreadId: ReadonlyMap<string, Usage | null>
  loading: boolean
}

export function useGroupMembersUsage(
  room: GroupRoom | null,
  enabled: boolean,
  revision: number,
): GroupMembersUsageState {
  const [byThreadId, setByThreadId] = useState<ReadonlyMap<string, Usage | null>>(() => new Map())
  const [loading, setLoading] = useState(false)

  const inspectableIds = useMemo(() => {
    if (!room) return []
    const members = activeGroupMembers(room)
    const ids: string[] = []
    const seen = new Set<string>()
    for (const member of members) {
      if (!isLocalInspectableMember(room, member) || seen.has(member.threadId)) continue
      seen.add(member.threadId)
      ids.push(member.threadId)
    }
    return ids
  }, [room])

  const idsKey = inspectableIds.join(',')

  useEffect(() => {
    if (!enabled || inspectableIds.length === 0) {
      setByThreadId(new Map())
      setLoading(false)
      return
    }
    const controller = new AbortController()
    const nextMap = new Map<string, Usage | null>()
    setLoading(true)
    let cursor = 0
    const worker = async (): Promise<void> => {
      while (!controller.signal.aborted && cursor < inspectableIds.length) {
        const id = inspectableIds[cursor++]
        if (!id) continue
        try {
          const raw = await client.inspectUsage(id, controller.signal)
          const parsed = usageInspectionOf(raw)
          if (controller.signal.aborted) return
          nextMap.set(id, parsed.usage)
          if (parsed.usage) publishThreadUsage(id, parsed.usage)
          setByThreadId(new Map(nextMap))
        } catch {
          if (controller.signal.aborted) return
          nextMap.set(id, null)
          setByThreadId(new Map(nextMap))
        }
      }
    }
    const workers = Array.from(
      { length: Math.min(MEMBER_USAGE_CONCURRENCY, inspectableIds.length) },
      () => worker(),
    )
    void Promise.all(workers).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [enabled, idsKey, revision])

  useEffect(() => {
    if (!enabled || inspectableIds.length === 0) return
    const controllers = new Map<string, AbortController>()
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    const stops: Array<() => void> = []

    for (const threadId of inspectableIds) {
      const stop = observeUsageChanges(
        threadId,
        () => {
          if (timers.has(threadId)) return
          const timer = setTimeout(() => {
            timers.delete(threadId)
            controllers.get(threadId)?.abort()
            const ctrl = new AbortController()
            controllers.set(threadId, ctrl)
            void client
              .inspectUsage(threadId, ctrl.signal)
              .then((raw) => {
                if (ctrl.signal.aborted) return
                const parsed = usageInspectionOf(raw)
                if (parsed.usage) publishThreadUsage(threadId, parsed.usage)
                setByThreadId((previous) => {
                  const next = new Map(previous)
                  next.set(threadId, parsed.usage)
                  return next
                })
              })
              .catch(() => undefined)
          }, 260)
          timers.set(threadId, timer)
        },
        () => undefined,
      )
      stops.push(stop)
    }

    return () => {
      for (const stop of stops) stop()
      for (const timer of timers.values()) clearTimeout(timer)
      for (const ctrl of controllers.values()) ctrl.abort()
    }
  }, [enabled, idsKey])

  return { byThreadId, loading }
}
