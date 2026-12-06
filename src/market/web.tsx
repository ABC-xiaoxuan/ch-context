import { useEffect, useId, useRef, useSyncExternalStore, type ReactElement } from 'react'
import { App, type DensityMode, type FontPreset, type PaletteTheme } from '../codexhost/App.tsx'
import { acquireBundledFonts } from '../codexhost/fonts.ts'
import type { ViewContext } from '../codexhost/hooks.ts'
import { createConversationDock, type InConversationLayout } from './conversation-dock.tsx'
import { MarketErrorBoundary } from './error-boundary.tsx'
import { createGroupPageBridge } from './group-bridge.ts'
import { createRightSidebarIntegration } from './right-sidebar.tsx'
import { createSessionBridge } from './session-bridge.ts'
import { createShadowMountManager } from './shadow.ts'
import { createThreadTreeBridge } from './tree-bridge.ts'
import type { JsonObject, WebExtensionApi } from './types.ts'

type Language = 'auto' | 'en' | 'zh'
type Locale = 'en' | 'zh-CN'
type OverlayMode = InConversationLayout
type StorageStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'unavailable'
type StatusScope = 'language' | 'appearance'

interface PreferencesSnapshot {
  language: Language
  active: Locale
  palette: PaletteTheme
  density: DensityMode
  font: FontPreset
  overlayMode: OverlayMode
  dockLiveBadge: boolean
  status: StorageStatus
  statusScope: StatusScope
}

interface PreferencesStore {
  getSnapshot(): PreferencesSnapshot
  subscribe(listener: () => void): () => void
  select(language: Language): Promise<void>
  selectPalette(palette: PaletteTheme): Promise<void>
  selectDensity(density: DensityMode): Promise<void>
  selectFont(font: FontPreset): Promise<void>
  selectOverlayMode(mode: OverlayMode): Promise<void>
  selectDockLiveBadge(enabled: boolean): Promise<void>
  dispose(): void
}

const title = { en: 'Context Insights', 'zh-CN': '上下文洞察' }
const noop = (): void => undefined

function automaticLocale(): Locale {
  const documentLanguage = typeof document === 'undefined' ? '' : document.documentElement.lang
  const browserLanguage = typeof navigator === 'undefined' ? '' : navigator.language
  return /^zh(?:[-_]|$)/i.test(documentLanguage.trim() || browserLanguage || 'en') ? 'zh-CN' : 'en'
}

function languageOf(values: JsonObject): Language {
  return values.language === 'en' || values.language === 'zh' ? values.language : 'auto'
}

function paletteOf(values: JsonObject): PaletteTheme {
  return values.palette === 'graphite' ||
    values.palette === 'paper' ||
    values.palette === 'slate'
    ? values.palette
    : 'crisp'
}

function densityOf(values: JsonObject): DensityMode {
  return values.density === 'compact' ? 'compact' : 'comfortable'
}

function fontOf(values: JsonObject): FontPreset {
  return values.font === 'mono-metrics' || values.font === 'system' ? values.font : 'modern'
}

function overlayModeOf(values: JsonObject): OverlayMode {
  return values.overlayMode === 'sidebar' ||
    values.overlayMode === 'drawer' ||
    values.overlayMode === 'full'
    ? values.overlayMode
    : 'auto'
}

function dockLiveBadgeOf(values: JsonObject): boolean {
  return values.dockLiveBadge === true
}

function createPreferencesStore(api: WebExtensionApi): PreferencesStore {
  let disposed = false
  let revision = 0
  let dirty: JsonObject = {}
  let snapshot: PreferencesSnapshot = {
    language: 'auto',
    active: automaticLocale(),
    palette: 'crisp',
    density: 'comfortable',
    font: 'modern',
    overlayMode: 'auto',
    dockLiveBadge: false,
    status: 'loading',
    statusScope: 'language',
  }
  const listeners = new Set<() => void>()
  const active = (): boolean => !disposed && !api.signal.aborted
  const update = (
    language: Language,
    palette: PaletteTheme,
    density: DensityMode,
    font: FontPreset,
    overlayMode: OverlayMode,
    dockLiveBadge: boolean,
    status: StorageStatus,
    statusScope: StatusScope = snapshot.statusScope,
  ): void => {
    if (!active()) return
    const locale = language === 'auto' ? automaticLocale() : language === 'zh' ? 'zh-CN' : 'en'
    if (
      snapshot.language === language &&
      snapshot.active === locale &&
      snapshot.palette === palette &&
      snapshot.density === density &&
      snapshot.font === font &&
      snapshot.overlayMode === overlayMode &&
      snapshot.dockLiveBadge === dockLiveBadge &&
      snapshot.status === status &&
      snapshot.statusScope === statusScope
    )
      return
    snapshot = {
      language,
      active: locale,
      palette,
      density,
      font,
      overlayMode,
      dockLiveBadge,
      status,
      statusScope,
    }
    for (const listener of listeners) listener()
  }
  const refreshAutomaticLocale = (): void => {
    if (snapshot.language === 'auto')
      update(
        'auto',
        snapshot.palette,
        snapshot.density,
        snapshot.font,
        snapshot.overlayMode,
        snapshot.dockLiveBadge,
        snapshot.status,
        snapshot.statusScope,
      )
  }
  let stopStorage = noop
  try {
    stopStorage = api.storage.onChange((values) => {
      if (!active()) return
      revision += 1
      if (snapshot.status !== 'saving') {
        dirty = {}
        update(
          languageOf(values),
          paletteOf(values),
          densityOf(values),
          fontOf(values),
          overlayModeOf(values),
          dockLiveBadgeOf(values),
          'ready',
          'language',
        )
      }
    })
  } catch {
    update(
      snapshot.language,
      snapshot.palette,
      snapshot.density,
      snapshot.font,
      snapshot.overlayMode,
      snapshot.dockLiveBadge,
      'unavailable',
      'language',
    )
  }
  const initialRevision = revision
  void (async () => {
    try {
      const values = await api.storage.get()
      if (revision === initialRevision)
        update(
          languageOf(values),
          paletteOf(values),
          densityOf(values),
          fontOf(values),
          overlayModeOf(values),
          dockLiveBadgeOf(values),
          'ready',
          'language',
        )
    } catch {
      if (revision === initialRevision)
        update(
          snapshot.language,
          snapshot.palette,
          snapshot.density,
          snapshot.font,
          snapshot.overlayMode,
          snapshot.dockLiveBadge,
          'unavailable',
          'language',
        )
    }
  })()
  const observer =
    typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
      ? new MutationObserver(refreshAutomaticLocale)
      : undefined
  observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  if (typeof window !== 'undefined')
    window.addEventListener('languagechange', refreshAutomaticLocale)
  const persist = async (
    nextLanguage: Language,
    nextPalette: PaletteTheme,
    nextDensity: DensityMode,
    nextFont: FontPreset,
    nextOverlayMode: OverlayMode,
    nextDockLiveBadge: boolean,
    patch: JsonObject,
    scope: StatusScope,
  ): Promise<void> => {
    if (!active() || snapshot.status === 'loading' || snapshot.status === 'saving') return
    revision += 1
    const pendingPatch: JsonObject = { ...dirty, ...patch }
    update(
      nextLanguage,
      nextPalette,
      nextDensity,
      nextFont,
      nextOverlayMode,
      nextDockLiveBadge,
      'saving',
      scope,
    )
    try {
      const values = await api.storage.get()
      if (!active()) return
      const merged: JsonObject = { ...values, ...pendingPatch }
      await api.storage.set(merged)
      dirty = {}
      update(
        languageOf(merged),
        paletteOf(merged),
        densityOf(merged),
        fontOf(merged),
        overlayModeOf(merged),
        dockLiveBadgeOf(merged),
        'saved',
        scope,
      )
    } catch {
      dirty = pendingPatch
      update(
        nextLanguage,
        nextPalette,
        nextDensity,
        nextFont,
        nextOverlayMode,
        nextDockLiveBadge,
        'unavailable',
        scope,
      )
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (!active()) return noop
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    select: (language) =>
      persist(
        language,
        snapshot.palette,
        snapshot.density,
        snapshot.font,
        snapshot.overlayMode,
        snapshot.dockLiveBadge,
        { language },
        'language',
      ),
    selectPalette: (palette) =>
      persist(
        snapshot.language,
        palette,
        snapshot.density,
        snapshot.font,
        snapshot.overlayMode,
        snapshot.dockLiveBadge,
        { palette },
        'appearance',
      ),
    selectDensity: (density) =>
      persist(
        snapshot.language,
        snapshot.palette,
        density,
        snapshot.font,
        snapshot.overlayMode,
        snapshot.dockLiveBadge,
        { density },
        'appearance',
      ),
    selectFont: (font) =>
      persist(
        snapshot.language,
        snapshot.palette,
        snapshot.density,
        font,
        snapshot.overlayMode,
        snapshot.dockLiveBadge,
        { font },
        'appearance',
      ),
    selectOverlayMode: (overlayMode) =>
      persist(
        snapshot.language,
        snapshot.palette,
        snapshot.density,
        snapshot.font,
        overlayMode,
        snapshot.dockLiveBadge,
        { overlayMode },
        'appearance',
      ),
    selectDockLiveBadge: (dockLiveBadge) =>
      persist(
        snapshot.language,
        snapshot.palette,
        snapshot.density,
        snapshot.font,
        snapshot.overlayMode,
        dockLiveBadge,
        { dockLiveBadge },
        'appearance',
      ),
    dispose() {
      if (disposed) return
      disposed = true
      observer?.disconnect()
      if (typeof window !== 'undefined')
        window.removeEventListener('languagechange', refreshAutomaticLocale)
      listeners.clear()
      stopStorage()
    },
  }
}

const settingsText = {
  en: {
    heading: 'Context Insights settings',
    language: 'Interface language',
    automatic: 'Automatic',
    automaticNote:
      'Automatic uses the document language, then the browser language. The native Web extension API does not expose the CodexHost interface language.',
    appearance: 'Appearance & density',
    palette: 'Palette',
    paletteCrisp: 'DSH Crisp',
    paletteGraphite: 'Apple Graphite',
    palettePaper: 'Warm Paper',
    paletteSlate: 'Precision Slate',
    density: 'Layout density',
    densityComfortable: 'Standard',
    densityCompact: 'Compact',
    font: 'Typography',
    fontModern: 'Modern Sans (Inter)',
    fontMonoMetrics: 'Mono Metrics',
    fontSystem: 'System',
    overlayLayout: 'In-conversation view',
    overlayAuto: 'Auto (right sidebar on 0.37+)',
    overlaySidebar: 'Right sidebar tab',
    overlayFull: 'Full overlay',
    overlayDrawer: 'Right drawer',
    dockLiveBadge: 'Dock occupancy badge',
    dockLiveOff: 'Observed only (zero idle requests)',
    dockLiveOn: 'Auto-fetch active thread',
    appearanceNote:
      'Applies only inside the Context Insights shadow panel and does not modify the CodexHost interface theme.',
    appearanceSaving: 'Saving appearance preference…',
    appearanceSaved: 'Appearance preference saved.',
    appearanceUnavailable:
      'Appearance applies for this activation. Settings could not be saved; choose an option again to retry.',
    loading: 'Loading language preference…',
    ready: 'Language changes apply to open Context Insights panels.',
    saving: 'Saving language preference…',
    saved: 'Language preference saved.',
    unavailable:
      'Language applies for this activation. Settings could not be loaded or saved; choose a language again to retry.',
    about: 'About',
    aboutNote:
      'Open Context Insights from the native right-sidebar tab strip or start guide (CodexHost 0.37+), from the composer dock beside the context meter (CodexHost 0.29+), via the compact in-conversation button on earlier versions, or from the left sidebar for Overview and Host-wide usage statistics. Current occupancy, cumulative billed tokens and Host statistics remain distinct; unavailable values stay unknown.',
    privacy: 'Read-only inspection and privacy',
    privacyNote:
      'Conversation data is read through the authenticated, same-origin CodexHost client channel. This extension does not change conversations, send their data to an external service, or start a backend process. Only extension UI preferences are saved in extension settings.',
    attribution:
      'ch-context is an independent adaptation of bowenliang123/dsh-context under Apache-2.0. It is not an official CodexHost or DeepSeek product.',
  },
  zh: {
    heading: '上下文洞察设置',
    language: '界面语言',
    automatic: '自动',
    automaticNote:
      '自动模式优先使用文档语言，其次使用浏览器语言。原生 Web 扩展 API 未提供 CodexHost 界面语言。',
    appearance: '外观与密度',
    palette: '配色方案',
    paletteCrisp: 'DSH 原味',
    paletteGraphite: '苹果素灰',
    palettePaper: '纸感暖灰',
    paletteSlate: '冷静石板',
    density: '界面密度',
    densityComfortable: '标准',
    densityCompact: '紧凑',
    font: '字体风格',
    fontModern: '现代清透 (Inter)',
    fontMonoMetrics: '等宽数值',
    fontSystem: '跟随系统',
    overlayLayout: '会话内打开方式',
    overlayAuto: '自动（0.37+ 优先原生右侧栏）',
    overlaySidebar: '原生右侧栏标签页',
    overlayFull: '全屏覆盖',
    overlayDrawer: '右侧抽屉',
    dockLiveBadge: '输入框占用徽标',
    dockLiveOff: '仅回显已观测（零空闲请求）',
    dockLiveOn: '自动拉取当前会话',
    appearanceNote: '仅作用于上下文洞察扩展的独立 Shadow DOM 面板，不会修改 CodexHost 宿主主题。',
    appearanceSaving: '正在保存外观偏好…',
    appearanceSaved: '外观偏好已保存。',
    appearanceUnavailable: '外观已在本次启用期间生效。设置保存失败；请重新选择以重试。',
    loading: '正在加载语言偏好…',
    ready: '语言更改会立即应用于已打开的上下文洞察面板。',
    saving: '正在保存语言偏好…',
    saved: '语言偏好已保存。',
    unavailable: '语言已在本次启用期间生效。设置加载或保存失败；请重新选择语言以重试。',
    about: '关于',
    aboutNote:
      '支持在 CodexHost 0.37+ 原生右侧工作区顶栏/开始页一键打开并与聊天并排停靠，亦可通过输入框下方“上下文”按钮（0.29+）、旧版浮窗入口或左侧栏进入总览与本机全局用量统计。当前占用、累计计费与整机统计严格区分，缺失值保持未知。',
    privacy: '只读查看与隐私',
    privacyNote:
      '会话数据通过经过身份验证的同源 CodexHost 客户端通道读取。本扩展不会修改会话、向外部服务发送会话数据或启动后台进程。扩展设置仅保存界面偏好。',
    attribution:
      'ch-context 基于 bowenliang123/dsh-context 独立改编，遵循 Apache-2.0 许可，并非 CodexHost 或 DeepSeek 官方产品。',
  },
}

function LanguageSelect({ store }: { store: PreferencesStore }): ReactElement {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const t = settingsText[snapshot.active === 'zh-CN' ? 'zh' : 'en']
  return (
    <select
      className="ch-market-language-select"
      aria-label={t.language}
      value={snapshot.language}
      disabled={snapshot.status === 'loading' || snapshot.status === 'saving'}
      onChange={(event) => {
        void store.select(event.currentTarget.value as Language)
      }}
    >
      <option value="auto">{snapshot.active === 'zh-CN' ? '自动' : 'Auto'}</option>
      <option value="en">English</option>
      <option value="zh">中文</option>
    </select>
  )
}

function PanelHost({
  ctx,
  store,
}: {
  ctx: ViewContext
  store: PreferencesStore
}): ReactElement {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return (
    <MarketErrorBoundary locale={snapshot.active}>
      <App
        ctx={ctx}
        palette={snapshot.palette}
        density={snapshot.density}
        font={snapshot.font}
        headerActions={<LanguageSelect store={store} />}
      />
    </MarketErrorBoundary>
  )
}

function Settings({ store }: { store: PreferencesStore }): ReactElement {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => acquireBundledFonts(rootRef.current?.ownerDocument), [])
  const t = settingsText[snapshot.active === 'zh-CN' ? 'zh' : 'en']
  const descriptionId = useId()
  const busy = snapshot.status === 'loading' || snapshot.status === 'saving'
  return (
    <div
      ref={rootRef}
      className="ch-context"
      lang={snapshot.active}
      data-ch-palette={snapshot.palette}
      data-ch-density={snapshot.density}
      data-ch-font={snapshot.font}
    >
      <div className="ch-shell" style={{ maxWidth: '76ch' }}>
        <header className="ch-page-heading">
          <div className="ch-heading-title">
            <h1>{t.heading}</h1>
          </div>
        </header>
        <section className="ch-card" aria-label={t.language}>
          <div className="ch-card-heading">
            <h2>{t.language}</h2>
          </div>
          <div
            role="group"
            aria-label={t.language}
            aria-describedby={descriptionId}
            className="ch-picker-header"
          >
            {(['auto', 'en', 'zh'] as const).map((language) => (
              <button
                key={language}
                type="button"
                className="ch-button"
                aria-pressed={snapshot.language === language}
                disabled={busy}
                style={{
                  minHeight: 44,
                  borderColor: snapshot.language === language ? 'var(--ch-accent)' : undefined,
                }}
                onClick={() => {
                  void store.select(language)
                }}
              >
                {language === 'auto' ? t.automatic : language === 'en' ? 'English' : '中文'}
              </button>
            ))}
          </div>
          <p id={descriptionId}>{t.automaticNote}</p>
          <p role="status" aria-live="polite" className="ch-note" style={{ marginTop: 8 }}>
            {snapshot.statusScope === 'language' ? t[snapshot.status] : t.ready}
          </p>
        </section>
        <section className="ch-card" aria-label={t.appearance}>
          <div className="ch-card-heading">
            <h2>{t.appearance}</h2>
          </div>
          <div className="ch-pref-row">
            <span className="ch-pref-label">{t.palette}</span>
            <div role="group" aria-label={t.palette} className="ch-picker-header">
              {(
                [
                  ['crisp', t.paletteCrisp],
                  ['graphite', t.paletteGraphite],
                  ['paper', t.palettePaper],
                  ['slate', t.paletteSlate],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="ch-button"
                  aria-pressed={snapshot.palette === key}
                  disabled={busy}
                  style={{
                    minHeight: 38,
                    borderColor: snapshot.palette === key ? 'var(--ch-accent)' : undefined,
                  }}
                  onClick={() => {
                    void store.selectPalette(key)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="ch-pref-row">
            <span className="ch-pref-label">{t.density}</span>
            <div role="group" aria-label={t.density} className="ch-picker-header">
              {(
                [
                  ['comfortable', t.densityComfortable],
                  ['compact', t.densityCompact],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="ch-button"
                  aria-pressed={snapshot.density === key}
                  disabled={busy}
                  style={{
                    minHeight: 38,
                    borderColor: snapshot.density === key ? 'var(--ch-accent)' : undefined,
                  }}
                  onClick={() => {
                    void store.selectDensity(key)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="ch-pref-row">
            <span className="ch-pref-label">{t.font}</span>
            <div role="group" aria-label={t.font} className="ch-picker-header">
              {(
                [
                  ['modern', t.fontModern],
                  ['mono-metrics', t.fontMonoMetrics],
                  ['system', t.fontSystem],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="ch-button"
                  aria-pressed={snapshot.font === key}
                  disabled={busy}
                  style={{
                    minHeight: 38,
                    borderColor: snapshot.font === key ? 'var(--ch-accent)' : undefined,
                  }}
                  onClick={() => {
                    void store.selectFont(key)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="ch-pref-row">
            <span className="ch-pref-label">{t.overlayLayout}</span>
            <div role="group" aria-label={t.overlayLayout} className="ch-picker-header">
              {(
                [
                  ['auto', t.overlayAuto],
                  ['sidebar', t.overlaySidebar],
                  ['drawer', t.overlayDrawer],
                  ['full', t.overlayFull],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="ch-button"
                  aria-pressed={snapshot.overlayMode === key}
                  disabled={busy}
                  style={{
                    minHeight: 38,
                    borderColor: snapshot.overlayMode === key ? 'var(--ch-accent)' : undefined,
                  }}
                  onClick={() => {
                    void store.selectOverlayMode(key)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="ch-pref-row">
            <span className="ch-pref-label">{t.dockLiveBadge}</span>
            <div role="group" aria-label={t.dockLiveBadge} className="ch-picker-header">
              {(
                [
                  [false, t.dockLiveOff],
                  [true, t.dockLiveOn],
                ] as const
              ).map(([enabled, label]) => (
                <button
                  key={String(enabled)}
                  type="button"
                  className="ch-button"
                  aria-pressed={snapshot.dockLiveBadge === enabled}
                  disabled={busy}
                  style={{
                    minHeight: 38,
                    borderColor: snapshot.dockLiveBadge === enabled ? 'var(--ch-accent)' : undefined,
                  }}
                  onClick={() => {
                    void store.selectDockLiveBadge(enabled)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="ch-note">{t.appearanceNote}</p>
          {snapshot.statusScope === 'appearance' &&
            (snapshot.status === 'saving' ||
              snapshot.status === 'saved' ||
              snapshot.status === 'unavailable') && (
              <p role="status" aria-live="polite" className="ch-note">
                {snapshot.status === 'saving'
                  ? t.appearanceSaving
                  : snapshot.status === 'saved'
                    ? t.appearanceSaved
                    : t.appearanceUnavailable}
              </p>
            )}
        </section>
        <section className="ch-card" aria-label={t.about}>
          <div className="ch-card-heading">
            <h2>{t.about}</h2>
          </div>
          <p>{t.aboutNote}</p>
        </section>
        <section className="ch-card" aria-label={t.privacy}>
          <div className="ch-card-heading">
            <h2>{t.privacy}</h2>
          </div>
          <p>{t.privacyNote}</p>
        </section>
        <footer className="ch-footer">{t.attribution}</footer>
      </div>
    </div>
  )
}

export function activate(api: WebExtensionApi): () => void {
  if (api.signal.aborted) return noop
  let disposed = false
  const cleanups = new Set<() => void>()
  const own = (cleanup: () => void): void => {
    if (disposed) cleanup()
    else cleanups.add(cleanup)
  }
  const unown = (cleanup: () => void): void => {
    cleanups.delete(cleanup)
  }
  const shadowManager = createShadowMountManager(api, () => disposed, own, unown)
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    api.signal.removeEventListener('abort', dispose)
    for (const cleanup of [...cleanups].reverse()) {
      try {
        cleanup()
      } catch {}
    }
    cleanups.clear()
    shadowManager.clear()
  }
  api.signal.addEventListener('abort', dispose, { once: true })
  if (api.signal.aborted) {
    dispose()
    return dispose
  }
  try {
    const store = createPreferencesStore(api)
    own(store.dispose)
    const sessionBridge = createSessionBridge(api)
    own(sessionBridge.dispose)
    const groupBridge = createGroupPageBridge(api)
    own(groupBridge.dispose)
    const treeBridge = createThreadTreeBridge(api)
    own(treeBridge.dispose)
    const uiSession = {
      adapter: {
        current: {
          getSnapshot: sessionBridge.getCurrentKeySnapshot,
          subscribe: sessionBridge.subscribe,
        },
      },
    }
    const uiWorkspace =
      typeof api.navigate?.openThread === 'function'
        ? {
            openSession(id: string): void {
              sessionBridge.openThread(id)
            },
          }
        : undefined
    const harnesses =
      typeof api.harnesses?.describe === 'function'
        ? {
            describe: (harnessId: string) => api.harnesses?.describe(harnessId),
          }
        : undefined
    const viewCtx: ViewContext = {
      get: (name: string) =>
        name === 'uiSession'
          ? uiSession
          : name === 'uiWorkspace'
            ? uiWorkspace
            : name === 'threadTree'
              ? treeBridge
              : name === 'harnesses'
                ? harnesses
                : undefined,
      locale: {
        getLocale: () => ({ active: store.getSnapshot().active }),
        subscribe: store.subscribe,
      },
    }
    const languageAction = <LanguageSelect store={store} />
    if (!disposed)
      own(
        api.panels.register({
          id: 'insights',
          title,
          placement: 'main',
          render: (container, signal) =>
            shadowManager.mount(container, signal, <PanelHost ctx={viewCtx} store={store} />),
        }),
      )
    if (!disposed)
      own(
        api.settings.registerPage({
          id: 'settings',
          title,
          render: (container, signal) =>
            shadowManager.mount(
              container,
              signal,
              <MarketErrorBoundary locale={store.getSnapshot().active}>
                <Settings store={store} />
              </MarketErrorBoundary>,
            ),
        }),
      )
    const rightSidebar = !disposed
      ? createRightSidebarIntegration({
          api,
          preferences: store,
          sessionBridge,
          groupBridge,
          viewCtx,
          shadowManager,
          languageAction,
        })
      : undefined
    if (rightSidebar) own(rightSidebar.dispose)
    if (!disposed)
      own(
        createConversationDock({
          api,
          preferences: store,
          sessionBridge,
          groupBridge,
          viewCtx,
          shadowManager,
          languageAction,
          rightSidebar,
        }),
      )
    if (!disposed) api.track(dispose)
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
