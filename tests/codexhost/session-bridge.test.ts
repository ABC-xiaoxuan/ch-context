import assert from 'node:assert/strict'
import test from 'node:test'
import { createSessionBridge } from '../../src/market/session-bridge.ts'
import type { WebExtensionActiveSession, WebExtensionApi } from '../../src/market/types.ts'

const THREAD_A = '11111111-1111-4111-8111-111111111111'
const THREAD_B = '22222222-2222-4222-8222-222222222222'

function makeSession(overrides: Partial<WebExtensionActiveSession>): WebExtensionActiveSession {
  return {
    id: THREAD_A,
    title: 'Primary thread',
    cwd: '/workspace/demo',
    workspaceId: 'ws-1',
    isBlank: false,
    isRemote: false,
    running: false,
    ...overrides,
  }
}

function makeMockApi(options: {
  initial?: WebExtensionActiveSession | null
  withSession?: boolean
  withNavigate?: boolean
} = {}) {
  const controller = new AbortController()
  let current = options.initial ?? null
  let unsubscribed = 0
  const sessionListeners = new Set<(session: WebExtensionActiveSession | null) => void>()
  const opened: string[] = []
  const api: WebExtensionApi = {
    signal: controller.signal,
    track: () => undefined,
    assets: { url: (path) => `/${path}` },
    storage: {
      get: async () => ({}),
      set: async (values) => values,
      onChange: () => () => undefined,
    },
    settings: { registerPage: () => () => undefined },
    panels: { register: () => () => undefined },
    ...(options.withSession !== false
      ? {
          session: {
            getActive: () => current,
            onChange: (listener) => {
              sessionListeners.add(listener)
              return () => {
                sessionListeners.delete(listener)
                unsubscribed += 1
              }
            },
          },
        }
      : {}),
    ...(options.withNavigate !== false
      ? {
          navigate: {
            openThread: async (id) => {
              opened.push(id)
            },
          },
        }
      : {}),
  }
  const emit = (next: WebExtensionActiveSession | null): void => {
    current = next
    for (const listener of [...sessionListeners]) listener(next)
  }
  return { api, controller, emit, opened, getUnsubscribed: () => unsubscribed }
}

test('session bridge preserves lastThreadId across null panel switch and clears on blank', () => {
  const mock = makeMockApi({ initial: makeSession({ id: THREAD_A }) })
  const bridge = createSessionBridge(mock.api)
  let notifications = 0
  const stop = bridge.subscribe(() => {
    notifications += 1
  })
  assert.equal(bridge.getSnapshot().hasSessionApi, true)
  assert.equal(bridge.getSnapshot().lastThreadId, THREAD_A)
  assert.equal(bridge.getCurrentKeySnapshot().key, THREAD_A)

  mock.emit(null)
  assert.equal(bridge.getSnapshot().active, null)
  assert.equal(bridge.getSnapshot().lastThreadId, THREAD_A)
  assert.equal(bridge.getCurrentKeySnapshot().key, THREAD_A)
  assert.equal(notifications, 1)

  mock.emit(makeSession({ id: 'draft:new', isBlank: true }))
  assert.equal(bridge.getSnapshot().lastThreadId, undefined)
  assert.equal(bridge.getCurrentKeySnapshot().key, undefined)

  mock.emit(makeSession({ id: THREAD_B, title: 'Second thread' }))
  assert.equal(bridge.getSnapshot().lastThreadId, THREAD_B)
  assert.equal(bridge.getCurrentKeySnapshot().key, THREAD_B)

  stop()
  bridge.dispose()
  bridge.dispose()
  assert.equal(mock.getUnsubscribed(), 1)
})

test('session bridge tracks pending navigate and falls back cleanly without session API', () => {
  const withNav = makeMockApi({ initial: makeSession({ id: THREAD_A }) })
  const bridge = createSessionBridge(withNav.api)
  assert.equal(bridge.openThread(THREAD_B), true)
  assert.deepEqual(withNav.opened, [THREAD_B])
  assert.equal(bridge.consumePendingNavigate(THREAD_A), false)
  assert.equal(bridge.consumePendingNavigate(THREAD_B), true)
  assert.equal(bridge.consumePendingNavigate(THREAD_B), false)
  bridge.dispose()

  const legacy = makeMockApi({ withSession: false, withNavigate: false })
  const legacyBridge = createSessionBridge(legacy.api)
  assert.equal(legacyBridge.getSnapshot().hasSessionApi, false)
  assert.equal(legacyBridge.getSnapshot().active, null)
  assert.equal(legacyBridge.getSnapshot().lastThreadId, undefined)
  assert.equal(legacyBridge.openThread(THREAD_A), false)
  legacyBridge.dispose()
})

test('session bridge degrades cleanly on onChange failure and handles openThread errors', async () => {
  const broken = makeMockApi({ initial: makeSession({ id: THREAD_A }) })
  broken.api.session!.onChange = () => {
    throw new Error('session unavailable')
  }
  const degraded = createSessionBridge(broken.api)
  assert.equal(degraded.getSnapshot().hasSessionApi, false)
  assert.equal(degraded.getSnapshot().active, null)
  assert.equal(degraded.getSnapshot().lastThreadId, undefined)
  degraded.dispose()

  const syncThrow = makeMockApi({ initial: makeSession({ id: THREAD_A }) })
  syncThrow.api.navigate!.openThread = () => {
    throw new Error('sync failure')
  }
  const syncBridge = createSessionBridge(syncThrow.api)
  assert.equal(syncBridge.openThread('draft:invalid'), false)
  assert.equal(syncBridge.openThread(THREAD_B), false)
  assert.equal(syncBridge.hasPendingNavigate(), false)
  syncBridge.dispose()

  const asyncReject = makeMockApi({ initial: makeSession({ id: THREAD_A }) })
  asyncReject.api.navigate!.openThread = () => Promise.reject(new Error('navigation unavailable'))
  const asyncBridge = createSessionBridge(asyncReject.api)
  let fallbackCalls = 0
  assert.equal(
    asyncBridge.openThread(THREAD_B, () => {
      fallbackCalls += 1
    }),
    true,
  )
  assert.equal(asyncBridge.hasPendingNavigate(), true)
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(fallbackCalls, 1)
  assert.equal(asyncBridge.hasPendingNavigate(), false)
  asyncBridge.dispose()
})
