import assert from 'node:assert/strict'
import { access, mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const THREAD_A = '11111111-1111-4111-8111-111111111111'
const THREAD_B = '22222222-2222-4222-8222-222222222222'
const THREAD_C = '33333333-3333-4333-8333-333333333333'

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

test('native market in-conversation dock and fallback overlay', async (t) => {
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
    define: { 'process.env.NODE_ENV': '"production"', __CH_CONTEXT_VERSION__: '"fixture"' },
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
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Conversation dock fixture</title><style>
    html,body{margin:0;height:100%;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f7f8fa;color:#111827}
    body[data-ds-dark-theme]{background:#0d0e11;color:#f3f5f8}
    #shell{display:flex;height:100vh;width:100vw;overflow:hidden}
    #sidebar{width:220px;flex:none;border-right:1px solid rgba(127,127,127,.18);padding:12px;box-sizing:border-box}
    #main{flex:1;min-width:0;height:100%;position:relative}
    [data-cx-region="conversation"]{position:relative;display:flex;flex-direction:column;height:100%;min-width:0}
    .mock-header{padding:12px 20px;border-bottom:1px solid rgba(127,127,127,.16);font-weight:600}
    .mock-messages{flex:1;padding:20px;overflow:auto;display:flex;flex-direction:column;gap:12px}
    .mock-bubble{max-width:680px;padding:12px 14px;border-radius:12px;background:rgba(127,127,127,.08)}
    .mock-composer{padding:8px 24px 8px;display:flex;flex-direction:column;align-items:center}
    .mock-input{width:100%;max-width:720px;height:68px;border-radius:14px;border:1px solid rgba(127,127,127,.22);background:rgba(255,255,255,.8);box-sizing:border-box;padding:10px 14px;color:rgba(127,127,127,.8)}
    body[data-ds-dark-theme] .mock-input{background:rgba(255,255,255,.05)}
    [data-cx-region="composer-dock"]{display:flex;align-items:center;justify-content:center;gap:12px;padding-top:6px;font-size:12px;color:#64748b}
    #panel{height:100%;width:100%}
    #panel:empty{display:none}
  </style></head><body>
    <div id="shell" data-cx-region="app">
      <aside id="sidebar" data-cx-region="sidebar">Sidebar</aside>
      <main id="main"><div id="panel"></div></main>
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
    else response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  let browser
  try {
    browser = await chromium.launch({ executablePath, headless: true })
    const address = server.address()
    const browserErrors = []
    const openPage = async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 } })
      const apiRequests = []
      page.on('pageerror', (error) => browserErrors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') browserErrors.push(message.text())
      })
      await page.route('**/api/ch/v1/events**', (route) =>
        route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': ok\n\n' }),
      )
      await page.route('**/api/session/**', async (route) => {
        const body = route.request().postDataJSON()
        apiRequests.push({ url: route.request().url(), body })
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
                      projections: {
                        values: {
                          title: 'Refactor streaming cache',
                          harnessIdentity: { id: 'codex' },
                        },
                      },
                    },
                    {
                      sessionId: THREAD_B,
                      cwd: '/repo/ch-context',
                      parentSessionId: THREAD_A,
                      origin: 'subagent',
                      updatedAt: 1764000010000,
                      projections: {
                        values: {
                          title: 'Subagent verification run',
                          harnessIdentity: { id: 'codex' },
                        },
                      },
                    },
                    {
                      sessionId: THREAD_C,
                      cwd: '/repo/other',
                      updatedAt: 1764000020000,
                      projections: {
                        values: {
                          title: 'Unrelated design thread',
                          harnessIdentity: { id: 'codex' },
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
                        data: {
                          content: [
                            { type: 'text', text: 'Inspect the context occupancy of this thread.' },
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
                            content: [
                              {
                                type: 'text',
                                text: 'Checked telemetry and verified bounded cache behavior.',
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
        await route.fulfill({ status: 404, body: '{}' })
      })
      await page.route('**/api/ch/v1/rpc', async (route) => {
        const body = route.request().postDataJSON()
        apiRequests.push(body)
        if (body?.method === 'codexhost/thread/usage/inspect') {
          const id = body?.params?.threadId
          const usage =
            id === THREAD_A
              ? {
                  contextUsedTokens: 76400,
                  contextWindowTokens: 200000,
                  contextUsagePercent: 38.2,
                  inputTokens: 120000,
                  outputTokens: 18000,
                  cachedInputTokens: 64000,
                }
              : id === THREAD_B
                ? {
                    contextUsedTokens: 48000,
                    contextWindowTokens: 200000,
                    contextUsagePercent: 24.0,
                    inputTokens: 54000,
                    outputTokens: 6200,
                    cachedInputTokens: 28000,
                  }
                : null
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
      await page.evaluate(() => {
        window.mountConversationDom = ({ phase = 'active', withDock = true } = {}) => {
          const main = document.querySelector('#main')
          const old = main.querySelector('[data-cx-region="conversation"]')
          if (old) old.remove()
          const conv = document.createElement('div')
          conv.setAttribute('data-cx-region', 'conversation')
          conv.setAttribute('data-phase', phase)
          conv.innerHTML = `
            <div class="mock-header" data-cx-region="topbar">Refactor streaming cache</div>
            <div class="mock-messages">
              <div class="mock-bubble">User: Please inspect the active conversation context.</div>
              <div class="mock-bubble">Assistant: Reviewing usage snapshots and loaded history.</div>
            </div>
            <div class="mock-composer">
              <div class="mock-input">Ask anything…</div>
              ${withDock ? '<div data-composer-dock data-cx-region="composer-dock"><span id="native-meter">◯ 38%</span></div>' : ''}
            </div>`
          main.append(conv)
          return conv
        }
        window.startHost = ({
          withSession = true,
          withNavigate = true,
          withComposerDockRegion = true,
          initialSession = null,
          language = 'en',
        } = {}) => {
          const controller = new AbortController()
          const panels = []
          const settings = []
          const mounts = new Set()
          const sessionListeners = new Set()
          const openedThreads = []
          let activeSession = initialSession
          let sessionUnsubscribed = 0
          const validRegions = new Set(
            withComposerDockRegion
              ? ['app', 'topbar', 'sidebar', 'conversation', 'composer-dock']
              : ['app', 'topbar', 'sidebar', 'conversation'],
          )
          const api = {
            signal: controller.signal,
            assets: { url: (path) => `/${path}` },
            track: () => undefined,
            dom: {
              mount: (target, position = 'append') => {
                let parent
                if (typeof target === 'string') {
                  if (!validRegions.has(target)) return undefined
                  if (target === 'composer-dock') {
                    const conv = document.querySelector('[data-cx-region="conversation"]')
                    parent = conv?.querySelector('[data-cx-region="composer-dock"]') ?? undefined
                  } else {
                    parent = document.querySelector(`[data-cx-region="${target}"]`) ?? undefined
                  }
                } else {
                  parent = target
                }
                if (!parent) return undefined
                const container = document.createElement('div')
                container.setAttribute('data-cx-web-ext-mount', 'ch-context')
                if (position === 'prepend') parent.prepend(container)
                else parent.append(container)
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
            ...(withSession
              ? {
                  session: {
                    getActive: () => (activeSession ? { ...activeSession } : null),
                    onChange: (listener) => {
                      sessionListeners.add(listener)
                      return () => {
                        sessionListeners.delete(listener)
                        sessionUnsubscribed += 1
                      }
                    },
                  },
                }
              : {}),
            ...(withNavigate
              ? {
                  navigate: {
                    openThread: async (id) => {
                      openedThreads.push(id)
                    },
                  },
                }
              : {}),
            panels: {
              register: (panel) => {
                panels.push(panel)
                return () => undefined
              },
            },
            settings: {
              registerPage: (page) => {
                settings.push(page)
                return () => undefined
              },
            },
            storage: {
              get: async () => ({ language }),
              set: async (values) => values,
              onChange: () => () => undefined,
            },
          }
          const stop = window.MarketEntry.activate(api)
          const emitSession = (next) => {
            activeSession = next
            for (const listener of [...sessionListeners]) listener(next ? { ...next } : null)
          }
          window.host = {
            api,
            controller,
            panels,
            settings,
            mounts,
            openedThreads,
            emitSession,
            stop,
            stats: () => ({
              mounts: mounts.size,
              domMounts: document.querySelectorAll('[data-cx-web-ext-mount="ch-context"]').length,
              sessionListeners: sessionListeners.size,
              sessionUnsubscribed,
            }),
          }
          return window.host
        }
      })
      return { page, apiRequests }
    }

    await t.test(
      '0.29+ composer-dock trigger locks active session, handles navigation, Esc, sidebar handoff and cleanup',
      async () => {
        const { page, apiRequests } = await openPage()
        try {
          await mkdir('.tmp/market-dock-tests', { recursive: true })
          await page.evaluate((threadA) => {
            window.mountConversationDom({ phase: 'active', withDock: true })
            window.startHost({
              withSession: true,
              withNavigate: true,
              withComposerDockRegion: true,
              initialSession: {
                id: threadA,
                title: 'Refactor streaming cache',
                cwd: '/repo/ch-context',
                workspaceId: 'ws-1',
                isBlank: false,
                isRemote: false,
                running: false,
              },
            })
          }, THREAD_A)

          const dockTrigger = page.locator('[data-cx-region="composer-dock"] .ch-dock-trigger')
          await dockTrigger.waitFor()
          assert.equal(await page.locator('.ch-inline-fab').count(), 0)
          assert.equal(apiRequests.length, 0)
          await page.screenshot({ path: '.tmp/market-dock-tests/dock-closed-light-1280.png' })

          await dockTrigger.click()
          await page
            .locator('.ch-inline-overlay .ch-occupancy-number strong')
            .filter({ hasText: '38.2%' })
            .waitFor()
          assert.equal(await page.locator('.ch-inline-overlay .ch-session-picker').count(), 0)
          assert.equal(
            await page.locator('.ch-inline-overlay .ch-embedded-session-pill').textContent(),
            'Refactor streaming cache',
          )
          await page.screenshot({ path: '.tmp/market-dock-tests/dock-open-light-1280.png' })

          await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
          await page.waitForTimeout(120)
          await page.screenshot({ path: '.tmp/market-dock-tests/dock-open-dark-1280.png' })
          await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))

          await page.locator('.ch-inline-overlay .ch-family-row').first().click()
          assert.deepEqual(await page.evaluate(() => window.host.openedThreads), [THREAD_B])
          await page.evaluate((threadB) => {
            window.host.emitSession(null)
            window.host.emitSession({
              id: threadB,
              title: 'Subagent verification run',
              cwd: '/repo/ch-context',
              workspaceId: 'ws-1',
              isBlank: false,
              isRemote: false,
              running: false,
            })
          }, THREAD_B)
          await page.waitForFunction(() => {
            const host = document.querySelector(
              '[data-cx-region="conversation"] > [data-cx-web-ext-mount="ch-context"] [data-ch-context-host]',
            )
            return host?.shadowRoot?.querySelector('.ch-occupancy-number strong')?.textContent === '24.0%'
          })

          await page.evaluate((threadC) => {
            window.host.emitSession({
              id: threadC,
              title: 'Unrelated design thread',
              cwd: '/repo/other',
              workspaceId: 'ws-2',
              isBlank: false,
              isRemote: false,
              running: false,
            })
          }, THREAD_C)
          await page.waitForFunction(() => {
            const host = document.querySelector(
              '[data-cx-region="conversation"] > [data-cx-web-ext-mount="ch-context"] [data-ch-context-host]',
            )
            return host?.shadowRoot?.querySelector('.ch-inline-overlay') === null
          })

          await page.evaluate((threadA) => {
            window.host.emitSession({
              id: threadA,
              title: 'Refactor streaming cache',
              cwd: '/repo/ch-context',
              workspaceId: 'ws-1',
              isBlank: false,
              isRemote: false,
              running: false,
            })
          }, THREAD_A)
          await dockTrigger.click()
          await page.locator('.ch-inline-overlay .ch-inline-back').waitFor()
          await page.locator('.ch-inline-overlay .ch-overlay-mode-btn').click()
          await page.locator('.ch-inline-overlay.is-drawer').waitFor()
          await page.locator('.ch-inline-overlay .ch-overlay-mode-btn').click()
          await page.waitForFunction(() => {
            const host = document.querySelector(
              '[data-cx-region="conversation"] > [data-cx-web-ext-mount="ch-context"] [data-ch-context-host]',
            )
            const overlay = host?.shadowRoot?.querySelector('.ch-inline-overlay')
            return overlay !== null && !overlay.classList.contains('is-drawer')
          })
          await page.keyboard.press('Escape')
          assert.equal(await page.locator('.ch-inline-overlay').count(), 0)
          await page.locator('[data-cx-region="composer-dock"] .ch-dock-badge').waitFor()
          assert.equal(
            await page.locator('[data-cx-region="composer-dock"] .ch-dock-badge').textContent(),
            '38%',
          )

          await page.keyboard.press('Alt+Shift+KeyI')
          await page.locator('.ch-inline-overlay .ch-inline-back').waitFor()
          await page.locator('.ch-inline-overlay .ch-inline-back').click()
          assert.equal(await page.locator('.ch-inline-overlay').count(), 0)

          await page.evaluate(() => {
            window.host.emitSession({
              id: 'draft:1',
              title: '',
              cwd: null,
              workspaceId: null,
              isBlank: true,
              isRemote: false,
              running: false,
            })
          })
          await page.waitForFunction(
            () =>
              document.querySelector(
                '[data-cx-region="composer-dock"] [data-cx-web-ext-mount="ch-context"]',
              ) === null,
          )

          await page.evaluate((threadA) => {
            window.host.emitSession({
              id: threadA,
              title: 'Refactor streaming cache',
              cwd: '/repo/ch-context',
              workspaceId: 'ws-1',
              isBlank: false,
              isRemote: false,
              running: false,
            })
          }, THREAD_A)
          await dockTrigger.waitFor()

          await page.evaluate(() => {
            document.querySelector('[data-cx-region="conversation"]')?.remove()
            window.host.emitSession(null)
            const panel = document.querySelector('#panel')
            window.host.panelSignal = new AbortController()
            window.host.panels[0].render(panel, window.host.panelSignal.signal)
          })
          await page
            .locator('#panel .ch-occupancy-number strong')
            .filter({ hasText: '38.2%' })
            .waitFor()

          await page.evaluate((threadA) => {
            window.host.panelSignal.abort()
            window.mountConversationDom({ phase: 'active', withDock: true })
            window.host.emitSession({
              id: threadA,
              title: 'Refactor streaming cache',
              cwd: '/repo/ch-context',
              workspaceId: 'ws-1',
              isBlank: false,
              isRemote: false,
              running: false,
            })
          }, THREAD_A)
          await dockTrigger.waitFor()

          const cleanup = await page.evaluate(() => {
            window.host.stop()
            return window.host.stats()
          })
          assert.deepEqual(cleanup, {
            mounts: 0,
            domMounts: 0,
            sessionListeners: 0,
            sessionUnsubscribed: 1,
          })
        } finally {
          await page.close()
        }
      },
    )

    await t.test(
      '0.28.2 fallback mounts floating trigger on active conversation, hides on hero, and opens in-place overlay',
      async () => {
        const { page } = await openPage()
        try {
          await mkdir('.tmp/market-dock-tests', { recursive: true })
          await page.evaluate(() => {
            window.mountConversationDom({ phase: 'hero', withDock: false })
            window.startHost({
              withSession: false,
              withNavigate: false,
              withComposerDockRegion: false,
              language: 'zh',
            })
          })
          await page.waitForTimeout(100)
          assert.equal(await page.locator('.ch-inline-fab').count(), 0)

          await page.evaluate(() => {
            document
              .querySelector('[data-cx-region="conversation"]')
              .setAttribute('data-phase', 'active')
          })
          const fab = page.locator('.ch-inline-fab')
          await fab.waitFor()
          assert.equal(await fab.textContent(), '上下文')
          await page.screenshot({ path: '.tmp/market-dock-tests/fallback-fab-light-1280.png' })

          await page.setViewportSize({ width: 595, height: 860 })
          await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
          await page.waitForTimeout(120)
          const fabBox = await fab.boundingBox()
          assert.ok(fabBox && fabBox.y < 140, `Expected top-right fab on narrow column, got ${JSON.stringify(fabBox)}`)
          await page.screenshot({ path: '.tmp/market-dock-tests/fallback-fab-dark-narrow.png' })

          await fab.click()
          await page.locator('.ch-inline-overlay .ch-inline-back').waitFor()
          assert.equal(
            await page.locator('.ch-inline-overlay .ch-inline-back').textContent(),
            '←返回对话',
          )
          await page.locator('.ch-inline-overlay .ch-overview-card').first().waitFor()
          await page.waitForTimeout(160)
          await page.screenshot({ path: '.tmp/market-dock-tests/fallback-open-dark-narrow.png' })

          await page.locator('.ch-inline-overlay .ch-inline-back').click()
          assert.equal(await page.locator('.ch-inline-overlay').count(), 0)
          await fab.waitFor()
          await page.waitForFunction(() => {
            const host = document.querySelector(
              '[data-cx-region="conversation"] > [data-cx-web-ext-mount="ch-context"] [data-ch-context-host]',
            )
            return host?.shadowRoot?.activeElement?.classList.contains('ch-inline-fab') === true
          })

          await fab.click()
          await page.locator('.ch-inline-overlay .ch-inline-back').waitFor()
          await page.evaluate(() => {
            document
              .querySelector('[data-cx-region="conversation"]')
              .setAttribute('data-phase', 'hero')
          })
          await page.waitForFunction(() => {
            const host = document.querySelector(
              '[data-cx-region="conversation"] > [data-cx-web-ext-mount="ch-context"] [data-ch-context-host]',
            )
            return (
              host?.shadowRoot?.querySelector('.ch-inline-overlay') === null &&
              host?.shadowRoot?.querySelector('.ch-inline-fab') === null
            )
          })

          const cleanup = await page.evaluate(() => {
            window.host.stop()
            return {
              ...window.host.stats(),
              nativeHeaderKept: Boolean(document.querySelector('.mock-header')),
            }
          })
          assert.deepEqual(cleanup, {
            mounts: 0,
            domMounts: 0,
            sessionListeners: 0,
            sessionUnsubscribed: 0,
            nativeHeaderKept: true,
          })
        } finally {
          await page.close()
        }
      },
    )

    await t.test('late-returned dom.mount container is disposed when activation aborts mid-mount', async () => {
      const { page } = await openPage()
      try {
        const result = await page.evaluate(() => {
          window.mountConversationDom({ phase: 'active', withDock: true })
          const controller = new AbortController()
          let disposedCount = 0
          const api = {
            id: 'ch-context',
            signal: controller.signal,
            assets: { url: (path) => `/${path}` },
            track: () => undefined,
            dom: {
              mount: (target) => {
                const parent = document.querySelector(`[data-cx-region="${target}"]`)
                const container = document.createElement('div')
                container.setAttribute('data-cx-web-ext-mount', 'ch-context')
                parent.append(container)
                controller.abort()
                return {
                  container,
                  dispose: () => {
                    disposedCount += 1
                    container.remove()
                  },
                }
              },
              mark: () => undefined,
              unmark: () => undefined,
            },
            panels: { register: () => () => undefined },
            settings: { registerPage: () => () => undefined },
            storage: {
              get: async () => ({}),
              set: async (values) => values,
              onChange: () => () => undefined,
            },
          }
          window.MarketEntry.activate(api)()
          return {
            disposedCount,
            domMounts: document.querySelectorAll('[data-cx-web-ext-mount="ch-context"]').length,
          }
        })
        assert.deepEqual(result, { disposedCount: 1, domMounts: 0 })
      } finally {
        await page.close()
      }
    })

    assert.deepEqual(browserErrors, [])
  } finally {
    await browser?.close()
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
})
