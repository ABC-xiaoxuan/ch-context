import { finiteNumber, recordOf } from './model.ts'

export type UsageStatisticsRange = 'today' | '7d' | '30d' | '90d' | 'all'

export interface UsageStatisticsTotals {
  requests: number
  inputTokens: number
  cachedInputTokens: number
  cacheWriteInputTokens: number
  cacheKnownInputTokens: number
  cacheHitCachedInputTokens: number
  cacheHitInputTokens: number
  outputTokens: number
  reasoningOutputTokens: number
  costUsd: number
  unpricedRequests: number
  unmeteredRequests: number
}

export interface UsageStatisticsDailyEntry extends UsageStatisticsTotals {
  date: string
  harness: string
}

export interface UsageStatisticsHarnessEntry extends UsageStatisticsTotals {
  harness: string
}

export interface UsageStatisticsModelEntry extends UsageStatisticsTotals {
  model: string | null
  harnessPricedRequests: number
}

export interface UsageStatisticsProjectEntry extends UsageStatisticsTotals {
  project: string | null
}

export interface UsageStatisticsCreditEntry {
  harness: string
  model: string | null
  credits: number
  reportedRequests: number
  requests: number
}

export interface HostUsageStatistics {
  range: UsageStatisticsRange
  from: string | null
  to: string
  reading: { complete: boolean; sources: number; read: number }
  failures: Array<{ harness: string; message: string }>
  modelLabels: Record<string, string>
  credits: UsageStatisticsCreditEntry[]
  totals: UsageStatisticsTotals
  daily: UsageStatisticsDailyEntry[]
  byHarness: UsageStatisticsHarnessEntry[]
  byModel: UsageStatisticsModelEntry[]
  byProject: UsageStatisticsProjectEntry[]
}

function safeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function parseTotals(value: unknown): UsageStatisticsTotals | null {
  const raw = recordOf(value)
  if (!raw) return null
  const requests = safeInt(raw.requests)
  const inputTokens = safeInt(raw.inputTokens)
  const cachedInputTokens = safeInt(raw.cachedInputTokens)
  const cacheWriteInputTokens = safeInt(raw.cacheWriteInputTokens)
  const cacheKnownInputTokens = safeInt(raw.cacheKnownInputTokens)
  const cacheHitCachedInputTokens = safeInt(raw.cacheHitCachedInputTokens)
  const cacheHitInputTokens = safeInt(raw.cacheHitInputTokens)
  const outputTokens = safeInt(raw.outputTokens)
  const reasoningOutputTokens = safeInt(raw.reasoningOutputTokens)
  const costUsd = finiteNumber(raw.costUsd)
  const unpricedRequests = safeInt(raw.unpricedRequests)
  const unmeteredRequests = safeInt(raw.unmeteredRequests)
  if (
    requests === null ||
    inputTokens === null ||
    cachedInputTokens === null ||
    cacheWriteInputTokens === null ||
    cacheKnownInputTokens === null ||
    cacheHitCachedInputTokens === null ||
    cacheHitInputTokens === null ||
    outputTokens === null ||
    reasoningOutputTokens === null ||
    costUsd === undefined ||
    unpricedRequests === null ||
    unmeteredRequests === null
  )
    return null
  return {
    requests,
    inputTokens,
    cachedInputTokens,
    cacheWriteInputTokens,
    cacheKnownInputTokens,
    cacheHitCachedInputTokens,
    cacheHitInputTokens,
    outputTokens,
    reasoningOutputTokens,
    costUsd,
    unpricedRequests,
    unmeteredRequests,
  }
}

export function parseUsageStatistics(value: unknown): HostUsageStatistics | null {
  const raw = recordOf(value)
  if (!raw) return null
  const range = raw.range
  if (
    range !== 'today' &&
    range !== '7d' &&
    range !== '30d' &&
    range !== '90d' &&
    range !== 'all'
  )
    return null
  const from = raw.from === null ? null : typeof raw.from === 'string' ? raw.from : undefined
  const to = typeof raw.to === 'string' ? raw.to : undefined
  if (from === undefined || to === undefined) return null
  const readingRaw = recordOf(raw.reading)
  const complete = typeof readingRaw?.complete === 'boolean' ? readingRaw.complete : undefined
  const sources = safeInt(readingRaw?.sources)
  const read = safeInt(readingRaw?.read)
  const totals = parseTotals(raw.totals)
  if (complete === undefined || sources === null || read === null || totals === null) return null

  const failures: Array<{ harness: string; message: string }> = []
  if (Array.isArray(raw.failures)) {
    for (const entry of raw.failures.slice(0, 64)) {
      const obj = recordOf(entry)
      if (typeof obj?.harness === 'string' && typeof obj.message === 'string') {
        failures.push({ harness: obj.harness, message: obj.message.slice(0, 500) })
      }
    }
  }

  const modelLabels: Record<string, string> = {}
  if (Array.isArray(raw.modelLabels)) {
    for (const entry of raw.modelLabels.slice(0, 512)) {
      const obj = recordOf(entry)
      if (typeof obj?.model === 'string' && typeof obj.label === 'string' && obj.label.trim()) {
        if (!Object.hasOwn(modelLabels, obj.model)) modelLabels[obj.model] = obj.label
      }
    }
  }

  const credits: UsageStatisticsCreditEntry[] = []
  if (Array.isArray(raw.credits)) {
    for (const entry of raw.credits.slice(0, 256)) {
      const obj = recordOf(entry)
      const amount = finiteNumber(obj?.credits)
      const reportedRequests = safeInt(obj?.reportedRequests)
      const requests = safeInt(obj?.requests)
      if (
        typeof obj?.harness === 'string' &&
        (obj.model === null || typeof obj.model === 'string') &&
        amount !== undefined &&
        reportedRequests !== null &&
        requests !== null
      ) {
        credits.push({
          harness: obj.harness,
          model: obj.model,
          credits: amount,
          reportedRequests,
          requests,
        })
      }
    }
  }

  const daily: UsageStatisticsDailyEntry[] = []
  if (Array.isArray(raw.daily)) {
    for (const entry of raw.daily.slice(-730)) {
      const obj = recordOf(entry)
      const parsed = parseTotals(obj)
      if (parsed && typeof obj?.date === 'string' && typeof obj.harness === 'string') {
        daily.push({ date: obj.date, harness: obj.harness, ...parsed })
      }
    }
  }

  const byHarness: UsageStatisticsHarnessEntry[] = []
  if (Array.isArray(raw.byHarness)) {
    for (const entry of raw.byHarness.slice(0, 64)) {
      const obj = recordOf(entry)
      const parsed = parseTotals(obj)
      if (parsed && typeof obj?.harness === 'string') {
        byHarness.push({ harness: obj.harness, ...parsed })
      }
    }
  }

  const byModel: UsageStatisticsModelEntry[] = []
  if (Array.isArray(raw.byModel)) {
    for (const entry of raw.byModel.slice(0, 256)) {
      const obj = recordOf(entry)
      const parsed = parseTotals(obj)
      const harnessPricedRequests = safeInt(obj?.harnessPricedRequests) ?? 0
      if (parsed && (obj?.model === null || typeof obj?.model === 'string')) {
        byModel.push({ model: obj.model, harnessPricedRequests, ...parsed })
      }
    }
  }

  const byProject: UsageStatisticsProjectEntry[] = []
  if (Array.isArray(raw.byProject)) {
    for (const entry of raw.byProject.slice(0, 256)) {
      const obj = recordOf(entry)
      const parsed = parseTotals(obj)
      if (parsed && (obj?.project === null || typeof obj?.project === 'string')) {
        byProject.push({ project: obj.project, ...parsed })
      }
    }
  }

  return {
    range,
    from,
    to,
    reading: { complete, sources, read },
    failures,
    modelLabels,
    credits,
    totals,
    daily,
    byHarness,
    byModel,
    byProject,
  }
}

export function statisticsCacheHitRate(totals: UsageStatisticsTotals): number | null {
  if (totals.cacheHitInputTokens <= 0) return null
  return Math.min(100, Math.max(0, (totals.cacheHitCachedInputTokens / totals.cacheHitInputTokens) * 100))
}
