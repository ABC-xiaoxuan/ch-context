import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const THREAD_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const THREAD_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const THREAD_C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ICON_DATA_URI =
  'data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="#2563eb"/></svg>')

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

test('CodexHost 0.37 native rightSidebar, thread tree, harnesses, full output and host stats', async (t) => {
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
    define: { 'process.env.NODE_ENV': '"production"', __CH_CONTEXT_VERSION__: '"1.3.0-test"' },
  })
  const cssParts = await Promise.all([
    readFile('src/codexhost/styles.css', 'utf8'),
    readFile('src/codexhost/telemetry.css', 'utf8'),
    readFile('src/codexhost/overview.css', 'utf8'),
    readFile('src/codexhost/timeline.css', 'utf8'),
    readFile('src/codexhost/inspector.css', 'utf8'),
    readFile('src/codexhost/activity.css', 'utf8'),
    readFile('src/codexhost/richtext.css', 'utf8'),
    readFile('src/market/inline.css', 'utf8'),
  ])
  const css = cssParts
    .join('\n')
    .replaceAll('body[data-ds-dark-theme]', ':host([data-ds-dark-theme])')
  const iconPng = await readFile('assets/icon.png')

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>CodexHost 0.37 fixture</title><style>
    html,body{margin:0;height:100%;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#111827}
    #shell{display:flex;height:100vh;width:100vw;overflow:hidden}
    #sidebar{width:200px;flex:none;border-right:1px solid rgba(127,127,127,.18)}
    #main{flex:1;min-width:0;display:flex;position:relative;height:100%}
    [data-cx-region="conversation"]{flex:1;min-width:0;display:flex;flex-direction:column;height:100%;position:relative}
    [data-cx-region="composer-dock"]{display:flex;align-items:center;justify-content:center;gap:10px;padding:8px}
    #right-sidebar{width:440px;flex:none;border-left:1px solid rgba(127,127,127,.18);height:100%;display:none}
    #right-sidebar.is-open{display:block}
    #panel{position:absolute;inset:0;height:100%;width:100%}
    #panel:empty{display:none}
  </style></head><body>
    <div id="shell" data-cx-region="app" data-cx-color-scheme="light">
      <aside id="sidebar" data-cx-region="sidebar">Sidebar</aside>
      <main id="main">
        <div data-cx-region="conversation" data-phase="active">
          <div style="flex:1;padding:16px">Conversation body</div>
          <div data-composer-dock data-cx-region="composer-dock"><span>Native meter</span></div>
        </div>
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
    const statsRanges = []
    const toolOutputRefs = []

    const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
    try {
      page.on('pageerror', (error) => browserErrors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') browserErrors.push(message.text())
      })

      await page.route('**/api/ch/v1/events**', (route) =>
        route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': ok\n\n' }),
      )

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
                      sessionId: THREAD_A,
                      cwd: '/repo/ch-context',
                      updatedAt: 1764000000000,
                      running: false,
                      projections: {
                        values: {
                          title: 'Align extension to CodexHost 0.37',
                          harnessIdentity: { id: 'codex', name: 'Codex CLI' },
                          codexhostRoleName: 'coordinator',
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
              result: { ok: true, value: { values: {}, asOfSeq: 3 } },
            }),
          })
          return
        }

        if (url.endsWith('/api/session/page')) {
          const sessionId = body?.payload?.args?.address?.sessionId ?? THREAD_A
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
                        time: 1764000000000,
                        data: { content: [{ type: 'text', text: 'Run test suite and inspect logs.' }] },
                      },
                    },
                    {
                      type: 'event',
                      event: {
                        sessionId,
                        seq: 2,
                        type: 'tool/call',
                        time: 1764000001000,
                        data: {
                          callId: 'call-1',
                          name: 'shell',
                          arguments: JSON.stringify({ command: 'npm run check' }),
                        },
                      },
                    },
                    {
                      type: 'event',
                      event: {
                        sessionId,
                        seq: 3,
                        type: 'tool/result',
                        time: 1764000004000,
                        data: {
                          message: {
                            source: { callId: 'call-1', name: 'shell' },
                            isError: false,
                            content: [{ type: 'text', text: 'preview line 1...' }],
                          },
                          meta: {
                            codexhostOutput: [
                              {
                                reference: {
                                  sessionId,
                                  epoch: 'epoch-1',
                                  seq: 3,
                                  turn: 1,
                                  callId: 'call-1',
                                  part: 0,
                                  version: '1',
                                },
                                length: 4096,
                                bytes: 4096,
                              },
                            ],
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

        if (url.endsWith('/api/session/toolOutput')) {
          const ref = body?.payload?.args?.callId
          toolOutputRefs.push(ref)
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'server-response',
              rpcId,
              result: {
                ok: true,
                value: {
                  text: 'FULL_TOOL_OUTPUT_VERIFIED_LINE_1\nAll 116 unit tests passed.',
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
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              result: {
                threadId: id,
                usage: {
                  contextUsedTokens: 84000,
                  contextWindowTokens: 200000,
                  contextUsagePercent: 42.0,
                  inputTokens: 132000,
                  outputTokens: 19400,
                  cachedInputTokens: 78000,
                  apiOutputTokensPerSecond: 63.4,
                  model: 'gpt-5-codex',
                },
                accountCredits: {
                  periodType: 'five_hour',
                  usedPercent: 25,
                  resetsAt: new Date(Date.now() + 5400 * 1000).toISOString(),
                },
                accountBalance: {
                  currency: 'USD',
                  amount: 18.5,
                },
              },
            }),
          })
          return
        }

        if (body?.method === 'codexhost/usage/statistics/get') {
          const range = body?.params?.range ?? '7d'
          statsRanges.push(range)
          const mult = range === '30d' ? 4 : 1
          const totals = {
            requests: 42 * mult,
            inputTokens: 640000 * mult,
            cachedInputTokens: 410000 * mult,
            cacheWriteInputTokens: 20000 * mult,
            cacheKnownInputTokens: 640000 * mult,
            cacheHitCachedInputTokens: 410000 * mult,
            cacheHitInputTokens: 640000 * mult,
            outputTokens: 88000 * mult,
            reasoningOutputTokens: 12000 * mult,
            costUsd: 3.25 * mult,
            unpricedRequests: 0,
            unmeteredRequests: 0,
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              result: {
                range,
                from: range === '30d' ? '2026-11-01' : '2026-11-24',
                to: '2026-12-01',
                reading: { sources: 1, read: 1, complete: true },
                failures: [],
                modelLabels: [{ model: 'gpt-5-codex', label: 'GPT-5 Codex' }],
                credits: [],
                totals,
                daily: [{ date: '2026-11-30', harness: 'codex', ...totals }],
                byModel: [{ model: 'gpt-5-codex', harnessPricedRequests: 0, ...totals }],
                byHarness: [{ harness: 'codex', ...totals }],
                byProject: [{ project: '/repo/ch-context', ...totals }],
              },
            }),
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

      const registration = await page.evaluate(
        ({ threadA, threadB, threadC, iconUri }) => {
          const controller = new AbortController()
          const panels = []
          const settings = []
          const mounts = new Set()
          const sessionListeners = new Set()
          const treeListeners = new Set()
          const openedThreads = []
          const toggleCalls = []
          const setTitleCalls = []
          let registeredTab = null
          let tabUnregistered = 0
          let treeUnsubscribed = 0
          let activeSession = {
            id: threadA,
            title: 'Align extension to CodexHost 0.37',
            cwd: '/repo/ch-context',
            workspaceId: 'ws-1',
            isBlank: false,
            isRemote: false,
            running: false,
          }
          let tabOpen = false
          let tabAbort = null
          let tabCleanup = null
          const tabSessionListeners = new Set()

          const renderTab = () => {
            const container = document.querySelector('#right-sidebar')
            container.classList.add('is-open')
            container.replaceChildren()
            tabAbort = new AbortController()
            tabCleanup = registeredTab.render(container, {
              tabId: 'context-tab-1',
              sessionId: activeSession?.id ?? '',
              session: activeSession ? { ...activeSession } : null,
              signal: tabAbort.signal,
              onSessionChange: (listener) => {
                tabSessionListeners.add(listener)
                return () => tabSessionListeners.delete(listener)
              },
              setTitle: (nextTitle) => {
                setTitleCalls.push(nextTitle)
              },
              close: () => {
                closeTab()
              },
            })
          }

          const closeTab = () => {
            tabOpen = false
            const abort = tabAbort
            tabAbort = null
            abort?.abort()
            const cleanup = tabCleanup
            tabCleanup = null
            cleanup?.()
            tabSessionListeners.clear()
            const container = document.querySelector('#right-sidebar')
            container.classList.remove('is-open')
            container.replaceChildren()
          }

          const treeSnapshot = {
            revision: 1,
            truncated: false,
            parents: {
              [threadB]: threadA,
            },
            delegations: {
              [threadB]: { createdAtMs: 1764000001000 },
            },
            handoffs: {
              [threadC]: { sourceThreadId: threadA, createdAtMs: 1764000002000 },
            },
            nodes: {
              [threadA]: {
                title: 'Align extension to CodexHost 0.37',
                harnessId: 'codex',
                status: 'idle',
                updatedAtMs: 1764000004000,
                archived: false,
              },
              [threadB]: {
                title: 'Subagent protocol verifier',
                harnessId: 'claude',
                status: 'running',
                updatedAtMs: 1764000005000,
                archived: false,
              },
              [threadC]: {
                title: 'Handoff release checklist',
                harnessId: 'codex',
                status: 'idle',
                updatedAtMs: 1764000006000,
                archived: true,
              },
            },
          }

          const api = {
            id: 'ch-context',
            signal: controller.signal,
            assets: { url: (path) => `/${path}` },
            track: () => undefined,
            dom: {
              mount: (target) => {
                const parent =
                  typeof target === 'string'
                    ? document.querySelector(`[data-cx-region="${target}"]`)
                    : target
                if (!parent) return undefined
                const container = document.createElement('div')
                container.setAttribute('data-cx-web-ext-mount', 'ch-context')
                parent.append(container)
                mounts.add(container)
                return {
                  container,
                  dispose: () => {
                    mounts.delete(container)
                    container.remove()
                  },
                }
              },
              mark: () => undefined,
              unmark: () => undefined,
            },
            session: {
              getActive: () => (activeSession ? { ...activeSession } : null),
              onChange: (listener) => {
                sessionListeners.add(listener)
                return () => sessionListeners.delete(listener)
              },
            },
            navigate: {
              openThread: async (id) => {
                openedThreads.push(id)
              },
            },
            rightSidebar: {
              registerTab: (tab) => {
                registeredTab = tab
                return () => {
                  tabUnregistered += 1
                  closeTab()
                  registeredTab = null
                }
              },
              openTab: (id) => {
                if (!registeredTab || registeredTab.id !== id) return false
                if (!tabOpen) {
                  tabOpen = true
                  renderTab()
                }
                return true
              },
              toggleTab: (id) => {
                toggleCalls.push(id)
                if (!registeredTab || registeredTab.id !== id) return false
                if (tabOpen) {
                  closeTab()
                  return false
                }
                tabOpen = true
                renderTab()
                return true
              },
            },
            threads: {
              watchTree: (listener) => {
                treeListeners.add(listener)
                listener(treeSnapshot)
                return () => {
                  treeListeners.delete(listener)
                  treeUnsubscribed += 1
                }
              },
            },
            harnesses: {
              describe: (id) =>
                id === 'codex'
                  ? { id: 'codex', name: 'Codex Official', icon: iconUri }
                  : id === 'claude'
                    ? { id: 'claude', name: 'Claude Code', icon: iconUri }
                    : undefined,
            },
            panels: {
              register: (panel) => {
                panels.push(panel)
                return () => undefined
              },
            },
            settings: {
              registerPage: (settingsPage) => {
                settings.push(settingsPage)
                return () => undefined
              },
            },
            storage: {
              get: async () => ({ language: 'en' }),
              set: async (values) => values,
              onChange: () => () => undefined,
            },
          }

          const stop = window.MarketEntry.activate(api)
          window.host37 = {
            panels,
            openedThreads,
            toggleCalls,
            setTitleCalls,
            isTabOpen: () => tabOpen,
            emitSession: (next) => {
              activeSession = next
              for (const listener of [...sessionListeners]) listener(next ? { ...next } : null)
              for (const listener of [...tabSessionListeners]) listener(next ? { ...next } : null)
            },
            stop,
            stats: () => ({
              mounts: mounts.size,
              domMounts: document.querySelectorAll('[data-cx-web-ext-mount="ch-context"]').length,
              tabUnregistered,
              treeListeners: treeListeners.size,
              treeUnsubscribed,
            }),
          }
          return {
            id: registeredTab?.id,
            icon: registeredTab?.icon,
            pinInStrip: registeredTab?.pinInStrip,
            showInGuide: registeredTab?.showInGuide,
            multiple: registeredTab?.multiple,
            keepMounted: registeredTab?.keepMounted,
          }
        },
        { threadA: THREAD_A, threadB: THREAD_B, threadC: THREAD_C, iconUri: ICON_DATA_URI },
      )

      assert.deepEqual(registration, {
        id: 'context',
        icon: '/assets/icon.png',
        pinInStrip: true,
        showInGuide: true,
        multiple: false,
        keepMounted: false,
      })

      const dockTrigger = page.locator('[data-cx-region="composer-dock"] .ch-dock-trigger')
      await dockTrigger.waitFor()
      await dockTrigger.click()
      assert.equal(await page.evaluate(() => window.host37.isTabOpen()), true)

      await page
        .locator('#right-sidebar .ch-occupancy-number strong')
        .filter({ hasText: '42.0%' })
        .waitFor()
      assert.equal(await page.locator('.ch-inline-overlay').count(), 0)

      await page.waitForFunction(() =>
        window.host37.setTitleCalls.some((entry) => entry && entry.en === 'Context · 42%'),
      )

      const quotaText = await page.locator('#right-sidebar .ch-quota-strip').textContent()
      assert.ok(quotaText?.includes('75%'), `Expected 75% remaining quota, got ${quotaText}`)
      assert.ok(quotaText?.includes('$18.50'), `Expected $18.50 balance, got ${quotaText}`)

      const harnessImgCount = await page.locator('#right-sidebar img.ch-harness-icon').count()
      assert.ok(harnessImgCount >= 1, `Expected harness <img> icons, got ${harnessImgCount}`)

      await page.evaluate(() => {
        document.querySelector('#shell')?.setAttribute('data-cx-color-scheme', 'dark')
      })
      await page.waitForFunction(() =>
        document
          .querySelector('#right-sidebar [data-ch-context-host]')
          ?.hasAttribute('data-ds-dark-theme'),
      )
      await page.evaluate(() => {
        document.querySelector('#shell')?.setAttribute('data-cx-color-scheme', 'light')
      })

      const familyRows = page.locator('#right-sidebar .ch-family-row')
      await familyRows.first().waitFor()
      const networkText = await page.locator('#right-sidebar .ch-net-stage').textContent()
      assert.ok(networkText?.includes('Subagent protocol verifier'))
      assert.ok(networkText?.includes('Handoff release checklist'))
      assert.ok(networkText?.includes('Claude Code'))
      assert.ok(networkText?.includes('Handoff'))
      await familyRows.first().click()
      assert.deepEqual(await page.evaluate(() => window.host37.openedThreads), [THREAD_B])

      const toolRow = page.locator('#right-sidebar .ch-record-item', { hasText: '#3' }).first()
      await toolRow.click()
      const loadFullBtn = page.locator('#right-sidebar .ch-full-output-btn')
      await loadFullBtn.waitFor()
      await loadFullBtn.click()
      await page
        .locator('#right-sidebar .ch-source-text')
        .filter({ hasText: 'FULL_TOOL_OUTPUT_VERIFIED_LINE_1' })
        .waitFor()
      assert.deepEqual(toolOutputRefs, ['call-1'])

      await dockTrigger.click()
      assert.equal(await page.evaluate(() => window.host37.isTabOpen()), false)
      assert.equal(await page.locator('.ch-inline-overlay').count(), 0)

      await page.keyboard.press('Alt+Shift+KeyI')
      assert.equal(await page.evaluate(() => window.host37.isTabOpen()), true)
      assert.equal(await page.locator('.ch-inline-overlay').count(), 0)

      await page.evaluate(() => {
        window.host37.emitSession({
          id: 'web-remote:node-1:session-9',
          title: 'Remote session',
          cwd: null,
          workspaceId: null,
          isBlank: false,
          isRemote: true,
          running: false,
        })
      })
      await page
        .locator('#right-sidebar .ch-empty p')
        .filter({ hasText: 'Remote host threads' })
        .waitFor()

      await page.evaluate(() => {
        window.host37.emitSession({
          id: 'draft:2',
          title: '',
          cwd: null,
          workspaceId: null,
          isBlank: true,
          isRemote: false,
          running: false,
        })
      })
      await page
        .locator('#right-sidebar .ch-empty p')
        .filter({ hasText: 'Start a conversation first' })
        .waitFor()

      await page.evaluate(() => {
        window.host37.emitSession(null)
        window.host37.panelAbort = new AbortController()
        window.host37.panels[0].render(
          document.querySelector('#panel'),
          window.host37.panelAbort.signal,
        )
      })

      await page
        .locator('#panel .ch-host-stats-card')
        .filter({ hasText: '$3.25' })
        .waitFor()
      await page
        .locator('#panel .ch-host-stats-card button', { hasText: '30d' })
        .click()
      await page
        .locator('#panel .ch-host-stats-card')
        .filter({ hasText: '$13.00' })
        .waitFor()
      assert.ok(statsRanges.includes('7d'))
      assert.ok(statsRanges.includes('30d'))

      const cleanup = await page.evaluate(() => {
        window.host37.panelAbort?.abort()
        window.host37.stop()
        return window.host37.stats()
      })
      assert.equal(cleanup.mounts, 0)
      assert.equal(cleanup.domMounts, 0)
      assert.equal(cleanup.tabUnregistered, 1)
      assert.equal(cleanup.treeListeners, 0)
      assert.ok(cleanup.treeUnsubscribed >= 1)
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
