import { createRoot } from 'react-dom/client'
import type { ReactElement } from 'react'
import type { WebExtensionApi } from './types.ts'

export type ShadowMountMode = 'fill' | 'inline' | 'overlay' | 'sidebar'

export interface ShadowMountManager {
  mount(
    container: HTMLElement,
    signal: AbortSignal,
    element: ReactElement,
    mode?: ShadowMountMode,
  ): () => void
  clear(): void
}

const noop = (): void => undefined

function detectDarkScheme(doc: Document, schemeTarget: HTMLElement | null): boolean {
  const hostScheme = schemeTarget?.getAttribute('data-cx-color-scheme')
  if (hostScheme === 'dark') return true
  if (hostScheme === 'light') return false
  if (doc.body?.hasAttribute('data-ds-dark-theme')) return true
  if (doc.documentElement?.getAttribute('data-cx-color-scheme') === 'dark') return true
  return false
}

export function createShadowMountManager(
  api: WebExtensionApi,
  isDisposed: () => boolean,
  own: (cleanup: () => void) => void,
  unown: (cleanup: () => void) => void,
): ShadowMountManager {
  const mounts = new Map<HTMLElement, () => void>()
  const active = (signal: AbortSignal): boolean =>
    !isDisposed() && !api.signal.aborted && !signal.aborted

  return {
    mount(
      container: HTMLElement,
      signal: AbortSignal,
      element: ReactElement,
      mode: ShadowMountMode = 'fill',
    ): () => void {
      if (!active(signal)) return noop
      mounts.get(container)?.()
      if (!active(signal)) return noop
      const doc = container.ownerDocument
      const host = doc.createElement('div')
      host.dataset.chContextHost = ''
      const inner = doc.createElement('div')
      if (mode === 'inline') {
        host.style.display = 'inline-flex'
        host.style.alignItems = 'center'
        inner.style.display = 'inline-flex'
        inner.style.alignItems = 'center'
      } else if (mode === 'overlay') {
        host.style.position = 'relative'
        host.style.width = '100%'
        host.style.height = '100%'
        host.style.pointerEvents = 'none'
        inner.style.position = 'relative'
        inner.style.width = '100%'
        inner.style.height = '100%'
        inner.style.pointerEvents = 'none'
      } else {
        host.style.height = '100%'
        host.style.minHeight = '0'
        host.style.width = '100%'
        host.style.minWidth = '0'
        inner.style.height = '100%'
        inner.style.minHeight = '0'
        inner.style.width = '100%'
        inner.style.minWidth = '0'
      }
      const shadow = host.attachShadow({ mode: 'open' })
      const stylesheet = doc.createElement('link')
      stylesheet.rel = 'stylesheet'
      stylesheet.href = api.assets.url('web/style.css')
      shadow.append(stylesheet, inner)
      if (!active(signal)) return noop
      const root = createRoot(inner)
      let unmounted = false
      const schemeTarget = container.closest<HTMLElement>('[data-cx-color-scheme]')
      const mirrorTheme = (): void => {
        if (!unmounted) {
          host.toggleAttribute('data-ds-dark-theme', detectDarkScheme(doc, schemeTarget))
        }
      }
      const observer =
        typeof MutationObserver !== 'undefined' ? new MutationObserver(mirrorTheme) : undefined
      const unmount = (): void => {
        if (unmounted) return
        unmounted = true
        signal.removeEventListener('abort', unmount)
        observer?.disconnect()
        if (mounts.get(container) === unmount) mounts.delete(container)
        unown(unmount)
        try {
          root.unmount()
        } finally {
          host.remove()
        }
      }
      mounts.set(container, unmount)
      own(unmount)
      signal.addEventListener('abort', unmount, { once: true })
      try {
        if (!active(signal)) unmount()
        else {
          mirrorTheme()
          if (doc.body) {
            observer?.observe(doc.body, {
              attributes: true,
              attributeFilter: ['data-ds-dark-theme'],
            })
          }
          if (schemeTarget && schemeTarget !== doc.body) {
            observer?.observe(schemeTarget, {
              attributes: true,
              attributeFilter: ['data-cx-color-scheme'],
            })
          }
          container.append(host)
          if (!active(signal)) unmount()
          else root.render(element)
        }
      } catch (error) {
        unmount()
        throw error
      }
      return unmount
    },
    clear(): void {
      mounts.clear()
    },
  }
}
