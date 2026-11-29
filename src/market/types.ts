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

export interface WebExtensionContribution {
  id: string
  title: { en: string; 'zh-CN': string }
  render(
    container: HTMLElement,
    signal: AbortSignal,
  ): void | WebExtensionDispose | Promise<void | WebExtensionDispose>
}

export interface WebExtensionApi {
  readonly id?: string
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
  navigate?: {
    openThread(threadId: string): Promise<void>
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
}
