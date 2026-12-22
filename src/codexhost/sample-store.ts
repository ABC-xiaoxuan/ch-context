import { finiteNumber, occupancyOf, type Sample, type Usage } from './model.ts'

const STORAGE_KEY = 'ch-context:samples:v1'
const MAX_THREADS = 16
const MAX_SAMPLES = 120

export interface OccupancyBadgeSnapshot {
  readonly percent: number
  readonly used?: number
  readonly capacity?: number
  readonly totalCostUsd?: number
  readonly updatedAt: number
}

interface StoredSampleRecord {
  updatedAt: number
  samples: Sample[]
}

function getSessionStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null
    return window.sessionStorage
  } catch {
    return null
  }
}

function sanitizeSample(value: unknown): Sample | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const time = finiteNumber(record.time)
  const percent = finiteNumber(record.percent)
  if (time === undefined || percent === undefined) return null
  const used = finiteNumber(record.used)
  const capacity = finiteNumber(record.capacity)
  return {
    time,
    percent,
    ...(used === undefined ? {} : { used }),
    ...(capacity === undefined || capacity === 0 ? {} : { capacity }),
  }
}

function readAllStored(): Record<string, StoredSampleRecord> {
  const storage = getSessionStorage()
  if (!storage) return {}
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, StoredSampleRecord> = {}
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const record = entry as Record<string, unknown>
      const updatedAt = finiteNumber(record.updatedAt) ?? 0
      const rawSamples = Array.isArray(record.samples) ? record.samples : []
      const samples = rawSamples
        .map(sanitizeSample)
        .filter((item): item is Sample => item !== null)
        .slice(-MAX_SAMPLES)
      if (samples.length > 0) out[id] = { updatedAt, samples }
    }
    return out
  } catch {
    return {}
  }
}

function writeAllStored(records: Record<string, StoredSampleRecord>): void {
  const storage = getSessionStorage()
  if (!storage) return
  try {
    const entries = Object.entries(records)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, MAX_THREADS)
    storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {}
}

export function loadPersistedSamples(threadId: string | undefined): Sample[] {
  if (!threadId) return []
  return readAllStored()[threadId]?.samples ?? []
}

export function savePersistedSamples(threadId: string | undefined, samples: readonly Sample[]): void {
  if (!threadId || samples.length === 0) return
  const all = readAllStored()
  all[threadId] = {
    updatedAt: Date.now(),
    samples: samples.slice(-MAX_SAMPLES),
  }
  writeAllStored(all)
}

const occupancyMap = new Map<string, OccupancyBadgeSnapshot>()
const occupancyListeners = new Set<() => void>()

export function publishThreadUsage(threadId: string | undefined, usage: Usage | null): void {
  if (!threadId) return
  const occ = occupancyOf(usage)
  if (!occ) {
    if (occupancyMap.delete(threadId)) {
      for (const listener of [...occupancyListeners]) listener()
    }
    return
  }
  const next: OccupancyBadgeSnapshot = {
    percent: occ.percent,
    ...(occ.used === undefined ? {} : { used: occ.used }),
    ...(occ.capacity === undefined ? {} : { capacity: occ.capacity }),
    ...(usage?.totalCostUsd === undefined ? {} : { totalCostUsd: usage.totalCostUsd }),
    updatedAt: Date.now(),
  }
  const prev = occupancyMap.get(threadId)
  if (
    prev &&
    prev.percent === next.percent &&
    prev.used === next.used &&
    prev.capacity === next.capacity &&
    prev.totalCostUsd === next.totalCostUsd
  ) {
    return
  }
  occupancyMap.set(threadId, next)
  if (occupancyMap.size > 64) {
    const oldest = occupancyMap.keys().next().value
    if (oldest !== undefined) occupancyMap.delete(oldest)
  }
  for (const listener of [...occupancyListeners]) listener()
}

export function getThreadOccupancy(threadId: string | undefined): OccupancyBadgeSnapshot | undefined {
  return threadId ? occupancyMap.get(threadId) : undefined
}

export function subscribeThreadOccupancy(listener: () => void): () => void {
  occupancyListeners.add(listener)
  return () => {
    occupancyListeners.delete(listener)
  }
}

export function clearOccupancyStore(): void {
  occupancyMap.clear()
  for (const listener of [...occupancyListeners]) listener()
}
