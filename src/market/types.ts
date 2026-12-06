import type { ThreadTreeSnapshot } from '../codexhost/relationships.ts'

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject

export interface JsonObject {
  [key: string]: JsonValue
}

export type WebExtensionRegion = 'app' | 'topbar' | 'sidebar' | 'conversation' | 'composer-dock'

export type WebExtensionDispose = () => void | Promise<void>

export interface WebExtensionMount {
  container: HTMLElement
  dispose: () => void
}

export interface WebExtensionActiveSession {
  readonly id: string
  readonly title: string
  readonly cwd: string | null
  readonly workspaceId: string | null
  readonly isBlank: boolean
  readonly isRemote: boolean
  readonly running: boolean
}

export interface WebExtensionLocalizedText {
  readonly en: string
  readonly 'zh-CN': string
}

export interface WebExtensionContribution {
  id: string
  title: WebExtensionLocalizedText
  render(
    container: HTMLElement,
    signal: AbortSignal,
  ): void | WebExtensionDispose | Promise<void | WebExtensionDispose>
}

export interface WebExtensionRightSidebarTabContext {
  readonly signal: AbortSignal
  readonly tabId: string
  readonly sessionId: string
  readonly session: WebExtensionActiveSession | null
  onSessionChange(listener: (session: WebExtensionActiveSession | null) => void): () => void
  readonly params?: JsonValue
  onParamsChange?(listener: (params: JsonValue | undefined) => void): () => void
  setTitle(title: string | WebExtensionLocalizedText | null): void
  close(): void
}

export type WebExtensionRightSidebarTabRender = (
  container: HTMLElement,
  context: WebExtensionRightSidebarTabContext,
) => void | WebExtensionDispose | Promise<void | WebExtensionDispose>

export interface WebExtensionRightSidebarTab {
  id: string
  title: WebExtensionLocalizedText
  description?: WebExtensionLocalizedText
  icon?: string
  multiple?: boolean
  keepMounted?: boolean
  showInGuide?: boolean
  pinInStrip?: boolean
  render: WebExtensionRightSidebarTabRender
}

export interface WebExtensionRightSidebarOpenOptions {
  params?: JsonValue
  revealIfOpened?: boolean
}

export interface WebExtensionRightSidebarApi {
  registerTab(tab: WebExtensionRightSidebarTab): () => void
  openTab(id: string, options?: WebExtensionRightSidebarOpenOptions): boolean
  toggleTab(id: string, options?: WebExtensionRightSidebarOpenOptions): boolean
}

export interface WebExtensionApi {
  readonly id?: string
  readonly apiVersion?: 1
  readonly signal: AbortSignal
  track(dispose: WebExtensionDispose): void
  assets: { url(path: string): string }
  dom?: {
    mount(
      target: HTMLElement | WebExtensionRegion,
      position?: 'append' | 'prepend',
    ): WebExtensionMount | undefined
    mark(target: Element, name: string): void
    unmark(target: Element, name: string): void
  }
  session?: {
    getActive(): WebExtensionActiveSession | null
    onChange(listener: (session: WebExtensionActiveSession | null) => void): () => void
  }
  threads?: {
    watchTree(callback: (tree: ThreadTreeSnapshot) => void): () => void
  }
  navigate?: {
    openThread(threadId: string): Promise<void>
  }
  harnesses?: {
    describe(harnessId: string): { name: string; icon?: string } | undefined
  }
  tabIcon?: {
    set(pngDataUrl: string | null): void
  }
  storage: {
    get(): Promise<JsonObject>
    set(values: JsonObject): Promise<JsonObject>
    onChange(listener: (values: JsonObject) => void): () => void
  }
  settings: {
    registerPage(page: WebExtensionContribution): () => void
  }
  panels: {
    register(panel: WebExtensionContribution & { placement: 'main' | 'sidebar' }): () => void
  }
  rightSidebar?: WebExtensionRightSidebarApi
}
