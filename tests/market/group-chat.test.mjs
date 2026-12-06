import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const ROOM_ID = '11111111-1111-4111-8111-111111111111'
const THREAD_LEAD = '22222222-2222-4222-8222-222222222222'
const THREAD_MATE = '33333333-3333-4333-8333-333333333333'
const ICON_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="4" fill="#2563eb"/></svg>',
  )

async function browserPath() {
  if (process.env.CH_CONTEXT_CHROME_PATH) return process.env.CH_CONTEXT_CHROME_PATH
  for (const path of [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ]) {
    try {
      await access(path)
      return path
    } catch {}
  }
}

test('CodexHost 0.37 Multi-Harness Group Chat rightSidebar, member drill-down, delivery envelope and overview', async (t) => {
  const executablePath = await browserPath()
  if (!executablePath) {
    t.skip('Set CH_CONTEXT_CHROME_PATH to an installed Chromium browser')
    return
  }

  const bundle = await build({
    entryPoints: ['src/market/web.tsx'],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    globalName: 'MarketEntry',
    jsx: 'automatic',
    loader: { '.woff2': 'binary' },
    define: { 'process.env.NODE_ENV': '"production"', __CH_CONTEXT_VERSION__: '"1.3.0-group"' },
  })
  const cssParts = await Promise.all([
    readFile('src/codexhost/styles.css', 'utf8'),
    readFile('src/codexhost/telemetry.css', 'utf8'),
    readFile('src/codexhost/overview.css', 'utf8'),
    readFile('src/codexhost/timeline.css', 'utf8'),
    readFile('src/codexhost/inspector.css', 'utf8'),
    readFile('src/codexhost/activity.css', 'utf8'),
    readFile('src/codexhost/richtext.css', 'utf8'),
    readFile('src/codexhost/groups.css', 'utf8'),
    readFile('src/market/inline.css', 'utf8'),
  ])
  const css = cssParts
    .join('\n')
    .replaceAll('body[data-ds-dark-theme]', ':host([data-ds-dark-theme])')
  const iconPng = await readFile('assets/icon.png')

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Group Chat fixture</title><style>
    html,body{margin:0;height:100%;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#0f172a}
    #shell{display:flex;height:100vh;width:100vw;overflow:hidden}
    #main{flex:1;min-width:0;display:flex;position:relative;height:100%}
    [data-group-chat-page]{flex:1;min-width:0;padding:18px}
    #right-sidebar{width:460px;flex:none;border-left:1px solid rgba(127,127,127,.2);height:100%;display:none}
    #right-sidebar.is-open{display:block}
    #panel{position:absolute;inset:0;width:100%;height:100%;background:#f8fafc}
    #panel:empty{display:none}
  </style></head><body>
    <div id="shell" data-cx-region="app" data-cx-color-scheme="light">
      <main id="main">
        <div data-group-chat-page="${ROOM_ID}">Group Chat Room Body</div>
        <aside id="right-sidebar"></aside>
        <div id="panel"></div>
      </main>
    </div>
    <script src="/entry.js"></script>
  </body></html>`

  const server = createServer((request, response) => {
    if (request.url === '/entry.js')
      response
        .writeHead(200, { 'content-type': 'application/javascript' })
        .end(bundle.outputFiles[0].text)
    else if (request.url === '/web/style.css')
      response.writeHead(200, { 'content-type': 'text/css' }).end(css)
    else if (request.url === '/assets/icon.png')
      response.writeHead(200, { 'content-type': 'image/png' }).end(iconPng)
    else response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

  let browser
  try {
    browser = await chromium.launch({ executablePath, headless: true })
    const address = server.address()
    const browserErrors = []
    let sawGroupRoomsEventParam = false
    let loadedEarlierSeq = null

    const roomPayload = {
      roomId: ROOM_ID,
      title: 'Architecture Review Squad',
      defaultCwd: '/repo/ch-context',
      unmentionedPolicy: 'none',
      unmentionedMemberId: 'm-lead',
      leaderMemberId: 'm-lead',
      leaderSyncedDefaultMember: true,
      allowAgentMentions: true,
      maxAgentHops: 10,
      lastSeq: 6,
      rosterVersion: 3,
      memoryVersion: 2,
      memoryMaxBytes: 4096,
      humanEpoch: 1,
      relayPaused: false,
      pinned: true,
      createdAt: '2026-12-06T08:00:00.000Z',
      updatedAt: '2026-12-06T09:50:00.000Z',
      members: [
        {
          memberId: 'm-lead',
          threadId: THREAD_LEAD,
          handle: 'codex-lead',
          displayName: 'Codex Lead',
          roleSlug: 'coordinator',
          roleSnapshot: { slug: 'coordinator', name: 'Coordinator' },
          harnessId: 'codex',
          status: 'active',
          showInSidebar: false,
          joinedAtSeq: 0,
          lastDeliveredSeq: 6,
          lastRosterVersion: 3,
          lastMemoryVersion: 2,
          createdAt: '2026-12-06T08:00:00.000Z',
        },
        {
          memberId: 'm-mate',
          threadId: THREAD_MATE,
          handle: 'claude-reviewer',
          displayName: 'Claude Reviewer',
          harnessId: 'claude',
          status: 'active',
          showInSidebar: false,
          joinedAtSeq: 1,
          lastDeliveredSeq: 4,
          lastRosterVersion: 2,
          lastMemoryVersion: 1,
          createdAt: '2026-12-06T08:05:00.000Z',
        },
      ],
    }

    const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
    try {
      page.on('pageerror', (error) => browserErrors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') browserErrors.push(message.text())
      })

      await page.route('**/api/ch/v1/events**', (route) => {
        if (route.request().url().includes('groupRoomsV1=1')) sawGroupRoomsEventParam = true
        return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': ok\n\n' })
      })

      await page.route('**/api/codexhost/groups/**', async (route) => {
        const body = route.request().postDataJSON()
        const rpcId = body?.rpcId
        const url = route.request().url()
        if (url.endsWith('/list')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: { ok: true, value: { rooms: [roomPayload] } },
            }),
          })
          return
        }
        if (url.endsWith('/get')) {
          const beforeSeq = body?.payload?.args?.beforeSeq
          if (beforeSeq !== undefined) {
            loadedEarlierSeq = beforeSeq
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                type: 'server-response',
                rpcId,
                result: {
                  ok: true,
                  value: {
                    room: roomPayload,
                    messages: [
                      {
                        roomId: ROOM_ID,
                        seq: 4,
                        messageId: 'msg-4',
                        senderType: 'user',
                        content: 'EARLIER_GROUP_MESSAGE_SEQ4',
                        mentionedMemberIds: ['m-lead'],
                        hopCount: 0,
                        createdAt: '2026-12-06T09:30:00.000Z',
                      },
                    ],
                    hasMore: false,
                  },
                },
              }),
            })
            return
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: {
                ok: true,
                value: {
                  room: roomPayload,
                  messages: [
                    {
                      roomId: ROOM_ID,
                      seq: 5,
                      messageId: 'msg-5',
                      senderType: 'user',
                      content: 'Please review the group chat integration.',
                      mentionedMemberIds: ['m-lead'],
                      hopCount: 0,
                      createdAt: '2026-12-06T09:40:00.000Z',
                    },
                    {
                      roomId: ROOM_ID,
                      seq: 6,
                      messageId: 'msg-6',
                      senderType: 'agent',
                      senderMemberId: 'm-lead',
                      senderName: 'Codex Lead',
                      senderThreadId: THREAD_LEAD,
                      content: 'Reviewed and delegated follow-up to @Claude Reviewer.',
                      mentionedMemberIds: ['m-mate'],
                      hopCount: 1,
                      durationMs: 3200,
                      createdAt: '2026-12-06T09:42:00.000Z',
                    },
                  ],
                  hasMore: true,
                },
              },
            }),
          })
          return
        }
        if (url.endsWith('/memory/read')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: {
                ok: true,
                value: {
                  roomId: ROOM_ID,
                  memoryVersion: 2,
                  content: '# Squad Memory\nKeep extension read-only.',
                  updatedAt: '2026-12-06T09:45:00.000Z',
                },
              },
            }),
          })
          return
        }
        await route.fulfill({ status: 404, body: '{}' })
      })

      await page.route('**/api/session/**', async (route) => {
        const body = route.request().postDataJSON()
        const rpcId = body?.rpcId
        const url = route.request().url()
        if (url.endsWith('/api/session/list')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: {
                ok: true,
                value: {
                  items: [
                    {
                      sessionId: THREAD_LEAD,
                      cwd: '/repo/ch-context',
                      updatedAt: 1764000010000,
                      projections: {
                        values: {
                          title: 'Codex Lead thread',
                          harnessIdentity: { id: 'codex', name: 'Codex CLI' },
                          roleSnapshot: { name: 'Coordinator' },
                        },
                      },
                    },
                    {
                      sessionId: THREAD_MATE,
                      cwd: '/repo/ch-context',
                      updatedAt: 1764000005000,
                      projections: {
                        values: {
                          title: 'Claude Reviewer thread',
                          harnessIdentity: { id: 'claude', name: 'Claude Code' },
                        },
                      },
                    },
                  ],
                  nextCursor: null,
                },
              },
            }),
          })
          return
        }
        if (url.endsWith('/api/session/projections')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: { ok: true, value: { values: {}, asOfSeq: 2 } },
            }),
          })
          return
        }
        if (url.endsWith('/api/session/page')) {
          const sessionId = body?.payload?.args?.address?.sessionId ?? THREAD_LEAD
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: {
                ok: true,
                value: {
                  records: [
                    {
                      type: 'event',
                      event: {
                        sessionId,
                        seq: 1,
                        type: 'user/message',
                        time: 1764000001000,
                        data: {
                          content: [
                            {
                              type: 'text',
                              text: `<codexhost_group room="${ROOM_ID}" title="Architecture Review Squad" you="Codex Lead"><roster version="3"></roster><memory version="2">Keep read-only.</memory><messages><message seq="5" sender_type="user">Please review.</message></messages></codexhost_group>`,
                            },
                          ],
                        },
                      },
                    },
                    {
                      type: 'event',
                      event: {
                        sessionId,
                        seq: 2,
                        type: 'assistant/message',
                        time: 1764000005000,
                        data: {
                          message: {
                            content: [{ type: 'text', text: 'Reviewed the group chat changes.' }],
                          },
                        },
                      },
                    },
                  ],
                  hasMore: false,
                },
              },
            }),
          })
          return
        }
        await route.fulfill({ status: 404, body: '{}' })
      })

      await page.route('**/api/ch/v1/rpc', async (route) => {
        const body = route.request().postDataJSON()
        if (body?.method === 'codexhost/thread/usage/inspect') {
          const id = body?.params?.threadId
          const usage =
            id === THREAD_LEAD
              ? {
                  contextUsedTokens: 144000,
                  contextWindowTokens: 200000,
                  contextUsagePercent: 72.0,
                  inputTokens: 180000,
                  outputTokens: 22000,
                  totalTokens: 202000,
                  totalCostUsd: 1.4,
                }
              : {
                  contextUsedTokens: 64000,
                  contextWindowTokens: 200000,
                  contextUsagePercent: 32.0,
                  inputTokens: 82000,
                  outputTokens: 9000,
                  totalTokens: 91000,
                  totalCostUsd: 0.6,
                }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ result: { threadId: id, usage } }),
          })
          return
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ result: {} }),
        })
      })

      await page.goto(`http://127.0.0.1:${address.port}/`)

      await page.evaluate(
        ({ leadId, iconUri }) => {
          const controller = new AbortController()
          const panels = []
          const openedThreads = []
          const setTitleCalls = []
          let registeredTab = null
          let tabOpen = false
          let tabAbort = null
          let tabCleanup = null

          const closeTab = () => {
            tabOpen = false
            tabAbort?.abort()
            tabAbort = null
            tabCleanup?.()
            tabCleanup = null
            const rs = document.querySelector('#right-sidebar')
            rs.classList.remove('is-open')
            rs.replaceChildren()
          }

          const openTab = () => {
            if (!registeredTab) return false
            if (!tabOpen) {
              tabOpen = true
              const rs = document.querySelector('#right-sidebar')
              rs.classList.add('is-open')
              rs.replaceChildren()
              tabAbort = new AbortController()
              tabCleanup = registeredTab.render(rs, {
                tabId: 'group-tab-1',
                sessionId: leadId,
                session: {
                  id: leadId,
                  title: 'Codex Lead thread',
                  cwd: '/repo/ch-context',
                  workspaceId: 'ws-1',
                  isBlank: false,
                  isRemote: false,
                  running: false,
                },
                signal: tabAbort.signal,
                onSessionChange: () => () => undefined,
                setTitle: (next) => setTitleCalls.push(next),
                close: closeTab,
              })
            }
            return true
          }

          const api = {
            id: 'ch-context',
            signal: controller.signal,
            assets: { url: (p) => `/${p}` },
            track: () => undefined,
            dom: {
              mount: () => undefined,
              mark: () => undefined,
              unmark: () => undefined,
            },
            session: {
              getActive: () => null,
              onChange: () => () => undefined,
            },
            navigate: {
              openThread: async (id) => {
                openedThreads.push(id)
              },
            },
            harnesses: {
              describe: (id) =>
                id === 'codex'
                  ? { name: 'Codex CLI', icon: iconUri }
                  : id === 'claude'
                    ? { name: 'Claude Code', icon: iconUri }
                    : undefined,
            },
            rightSidebar: {
              registerTab: (tab) => {
                registeredTab = tab
                return () => {
                  closeTab()
                  registeredTab = null
                }
              },
              openTab: (id) => (registeredTab?.id === id ? openTab() : false),
              toggleTab: (id) => {
                if (registeredTab?.id !== id) return false
                if (tabOpen) {
                  closeTab()
                  return false
                }
                return openTab()
              },
            },
            panels: {
              register: (panel) => {
                panels.push(panel)
                return () => undefined
              },
            },
            settings: {
              registerPage: () => () => undefined,
            },
            storage: {
              get: async () => ({ language: 'en' }),
              set: async (v) => v,
              onChange: () => () => undefined,
            },
          }
          const stop = window.MarketEntry.activate(api)
          window.groupHost = {
            panels,
            openedThreads,
            setTitleCalls,
            isTabOpen: () => tabOpen,
            stop,
          }
        },
        { leadId: THREAD_LEAD, iconUri: ICON_URI },
      )

      await page.keyboard.press('Alt+Shift+KeyI')
      assert.equal(await page.evaluate(() => window.groupHost.isTabOpen()), true)

      await page
        .locator('#right-sidebar .ch-group-inspector')
        .filter({ hasText: 'Architecture Review Squad' })
        .waitFor()
      await page
        .locator('#right-sidebar .ch-group-kpi')
        .filter({ hasText: '72.0%' })
        .waitFor()
      await page.waitForFunction(() =>
        window.groupHost.setTitleCalls.some((entry) => entry && entry.en === 'Group · 72%'),
      )

      const memberText = await page.locator('#right-sidebar .ch-group-members-card').textContent()
      assert.ok(memberText?.includes('Codex Lead'))
      assert.ok(memberText?.includes('Claude Reviewer'))
      assert.ok(memberText?.includes('Delivered 4/6 (+2 unread)'))
      assert.ok(memberText?.includes('Roster v2/v3'))

      await page
        .locator('#right-sidebar .ch-group-memory-card button[aria-expanded]')
        .click()
      await page
        .locator('#right-sidebar .ch-group-memory-body')
        .filter({ hasText: 'Keep extension read-only.' })
        .waitFor()

      await page
        .locator('#right-sidebar .ch-group-timeline-card button', { hasText: 'Load earlier messages' })
        .click()
      await page
        .locator('#right-sidebar .ch-group-msg-row')
        .filter({ hasText: 'EARLIER_GROUP_MESSAGE_SEQ4' })
        .waitFor()
      assert.equal(loadedEarlierSeq, 5)

      await page
        .locator('#right-sidebar [data-group-member-id="m-mate"] button[title="Open thread"]')
        .click()
      assert.deepEqual(await page.evaluate(() => window.groupHost.openedThreads), [THREAD_MATE])

      await page
        .locator('#right-sidebar [data-group-member-id="m-lead"] .ch-group-inspect-btn')
        .click()
      await page
        .locator('#right-sidebar .ch-occupancy-number strong')
        .filter({ hasText: '72.0%' })
        .waitFor()

      await page.locator('#right-sidebar .ch-record-item', { hasText: '#1' }).first().click()
      await page
        .locator('#right-sidebar .ch-group-delivery-strip')
        .filter({ hasText: 'Architecture Review Squad' })
        .waitFor()

      const teammatesText = await page.locator('#right-sidebar .ch-group-teammates').textContent()
      assert.ok(teammatesText?.includes('Claude Reviewer'))

      await page.locator('#right-sidebar .ch-group-back-btn').click()
      await page.locator('#right-sidebar .ch-group-members-card').waitFor()

      await page.evaluate(() => {
        window.groupHost.panelAbort = new AbortController()
        window.groupHost.panels[0].render(
          document.querySelector('#panel'),
          window.groupHost.panelAbort.signal,
        )
      })
      await page
        .locator('#panel [data-overview-group-id]')
        .filter({ hasText: 'Architecture Review Squad' })
        .waitFor()
      await page.locator('#panel [data-overview-group-id]').first().click()
      await page
        .locator('#panel .ch-group-inspector')
        .filter({ hasText: 'Architecture Review Squad' })
        .waitFor()

      await page.evaluate(() => {
        window.groupHost.panelAbort?.abort()
        window.groupHost.stop()
      })
      assert.equal(sawGroupRoomsEventParam, true)
      assert.deepEqual(browserErrors, [])
    } finally {
      await page.close()
    }
  } finally {
    await browser?.close()
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
})
