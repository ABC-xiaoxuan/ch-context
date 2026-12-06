import { useState, type ReactElement } from 'react'

export interface HarnessDescriptor {
  readonly id: string
  readonly name: string
  readonly icon?: string
}

export type HarnessResolver = (harnessId: string) => { name: string; icon?: string } | undefined

export function resolveHarnessDescriptor(
  harnessId: string | undefined,
  fallbackName: string | undefined,
  resolver?: HarnessResolver,
): HarnessDescriptor {
  const id = harnessId?.trim() || 'codexhost'
  let described: { name: string; icon?: string } | undefined
  if (harnessId && resolver) {
    try {
      described = resolver(harnessId)
    } catch {
      described = undefined
    }
  }
  const name = described?.name?.trim() || fallbackName?.trim() || harnessId?.trim() || 'CodexHost'
  const icon = described?.icon?.trim() || undefined
  return {
    id,
    name,
    ...(icon ? { icon } : {}),
  }
}

export function HarnessIcon({
  icon,
  size = 14,
}: {
  icon?: string
  size?: number
}): ReactElement {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  if (icon && failedUrl !== icon) {
    return (
      <img
        src={icon}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="ch-harness-icon"
        onError={() => setFailedUrl(icon)}
      />
    )
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="ch-harness-icon is-fallback"
    >
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
      <path d="M5.5 8h5M8 5.5v5" />
    </svg>
  )
}
