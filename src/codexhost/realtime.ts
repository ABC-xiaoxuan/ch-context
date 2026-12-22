import { recordOf } from './model.ts'

const USAGE_INVALIDATION_METHODS = new Set([
  'codexhost/thread/usage/updated',
  'thread/tokenUsage/updated',
  'thread/updated',
  'thread/compacted',
  'turn/completed',
])

export function usageInvalidationMethod(value: unknown, threadId: string): string | null {
  const event = recordOf(value)
  if (event?.type !== 'changed') return null
  if (typeof event.threadId === 'string' && event.threadId !== threadId) return null
  return typeof event.method === 'string' && USAGE_INVALIDATION_METHODS.has(event.method)
    ? event.method
    : null
}

export function isUsageInvalidation(value: unknown, threadId: string): boolean {
  return usageInvalidationMethod(value, threadId) !== null
}

export function observeUsageChanges(
  threadId: string,
  invalidate: (method?: string) => void,
  connected: (value: boolean) => void,
  fetcher: typeof fetch = fetch,
): () => void {
  const lifetime = new AbortController()
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  const connect = async (): Promise<void> => {
    try {
      const response = await fetcher('api/ch/v1/events', {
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
            const line = pending.slice(start, newline).trim()
            start = newline + 1
            if (!line) continue
            try {
              const method = usageInvalidationMethod(JSON.parse(line), threadId)
              if (method !== null) invalidate(method)
            } catch {
              continue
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
    connected(false)
    retryTimer = setTimeout(
      () => {
        void connect()
      },
      Math.min(15000, 1000 * 2 ** attempt++),
    )
  }
  void connect()
  return () => {
    lifetime.abort()
    if (retryTimer !== undefined) clearTimeout(retryTimer)
  }
}
