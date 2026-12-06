export interface Usage {
  inputTokens?: number
  cachedInputTokens?: number
  cacheWriteInputTokens?: number
  outputTokens?: number
  totalTokens?: number
  reasoningOutputTokens?: number
  totalCostUsd?: number
  totalCredits?: number
  contextUsedTokens?: number
  contextWindowTokens?: number
  contextUsagePercent?: number
  cacheHitRatePercent?: number
  sessionCacheHitRatePercent?: number
  outputTokensPerSecond?: number
  sessionOutputTokensPerSecond?: number
  apiOutputTokensPerSecond?: number
  timeToFirstOutputMs?: number
  latestRequestTimeToFirstOutputMs?: number
  planFiveHourUsedPercent?: number
  planFiveHourResetsAtUnix?: number
  planSevenDayUsedPercent?: number
  planSevenDayResetsAtUnix?: number
  costSource?: 'publicPrice' | 'native'
  unpricedModels?: string[]
}

export type AccountCreditsPeriod = 'weekly' | 'monthly' | 'five_hour' | 'seven_day' | 'unknown'

export interface AccountCreditsWindow {
  label?: string
  product?: string
  scopeId?: string
  scopeLabel?: string
  periodType?: AccountCreditsPeriod
  used?: number
  limit?: number
  unit?: string
  usedPercent: number
  resetsAt?: string
  isPrimary: boolean
}

export interface AccountResetCredits {
  availableCount: number
  nextExpiresAt?: string
}

export interface AccountCredits {
  periodType: AccountCreditsPeriod
  usedPercent: number
  used?: number
  limit?: number
  unit?: string
  label?: string
  resetsAt?: string
  windows: AccountCreditsWindow[]
  resetCredits?: AccountResetCredits
}

export interface AccountBalance {
  amount: number
  currency: string
  label?: string
}

export interface UsageInspection {
  usage: Usage | null
  accountCredits?: AccountCredits
  accountBalance?: AccountBalance
  accountCreditsSupported?: boolean
}

export interface Sample {
  time: number
  percent: number
  used?: number
  capacity?: number
}

export function isThreadId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
}

export function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function percentNumber(value: unknown): number | undefined {
  const num = finiteNumber(value)
  return num !== undefined && num <= 100 ? num : undefined
}

function nonEmptyString(value: unknown, maxLength = 256): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : undefined
}

function periodOf(value: unknown): AccountCreditsPeriod | undefined {
  return value === 'weekly' ||
    value === 'monthly' ||
    value === 'five_hour' ||
    value === 'seven_day' ||
    value === 'unknown'
    ? value
    : undefined
}

const NUMERIC_FIELDS = [
  'inputTokens',
  'cachedInputTokens',
  'cacheWriteInputTokens',
  'outputTokens',
  'totalTokens',
  'reasoningOutputTokens',
  'totalCostUsd',
  'totalCredits',
  'contextUsedTokens',
  'contextWindowTokens',
  'contextUsagePercent',
  'cacheHitRatePercent',
  'sessionCacheHitRatePercent',
  'outputTokensPerSecond',
  'sessionOutputTokensPerSecond',
  'apiOutputTokensPerSecond',
  'timeToFirstOutputMs',
  'latestRequestTimeToFirstOutputMs',
  'planFiveHourUsedPercent',
  'planFiveHourResetsAtUnix',
  'planSevenDayUsedPercent',
  'planSevenDayResetsAtUnix',
] as const

export function usageOf(value: unknown): Usage | null {
  const envelope = recordOf(value)
  const raw = recordOf(envelope?.usage)
  if (raw === null) return null
  const usage: Usage = {}
  for (const field of NUMERIC_FIELDS) {
    const number = finiteNumber(raw[field])
    if (number !== undefined) usage[field] = number
  }
  if (usage.contextWindowTokens === 0) delete usage.contextWindowTokens
  if (raw.costSource === 'publicPrice' || raw.costSource === 'native')
    usage.costSource = raw.costSource
  if (Array.isArray(raw.unpricedModels))
    usage.unpricedModels = raw.unpricedModels
      .filter((name): name is string => typeof name === 'string')
      .slice(0, 100)
  return NUMERIC_FIELDS.some((field) => usage[field] !== undefined) ? usage : null
}

function parseAccountCredits(value: unknown): AccountCredits | undefined {
  const raw = recordOf(value)
  if (!raw) return undefined
  const usedPercent = percentNumber(raw.usedPercent)
  const periodType = periodOf(raw.periodType)
  if (usedPercent === undefined || periodType === undefined) return undefined
  const used = finiteNumber(raw.used)
  const limit = finiteNumber(raw.limit)
  const unit = nonEmptyString(raw.unit, 32)
  const label = nonEmptyString(raw.label)
  const resetsAt = nonEmptyString(raw.resetsAt)
  const scope = recordOf(raw.scope)
  const scopeId = nonEmptyString(scope?.id)
  const scopeLabel = nonEmptyString(scope?.label)
  const windows: AccountCreditsWindow[] = [
    {
      periodType,
      usedPercent,
      isPrimary: true,
      ...(label ? { label } : {}),
      ...(scopeId ? { scopeId } : {}),
      ...(scopeLabel ? { scopeLabel } : {}),
      ...(used === undefined ? {} : { used }),
      ...(limit === undefined ? {} : { limit }),
      ...(unit ? { unit } : {}),
      ...(resetsAt ? { resetsAt } : {}),
    },
  ]
  if (Array.isArray(raw.productUsage)) {
    for (const item of raw.productUsage.slice(0, 16)) {
      const entry = recordOf(item)
      if (!entry) continue
      const product = nonEmptyString(entry.product)
      const entryPercent = percentNumber(entry.usagePercent)
      if (!product || entryPercent === undefined) continue
      const entryPeriod = periodOf(entry.periodType)
      const entryScope = recordOf(entry.scope)
      const entryScopeId = nonEmptyString(entryScope?.id)
      const entryScopeLabel = nonEmptyString(entryScope?.label)
      const entryUsed = finiteNumber(entry.used)
      const entryLimit = finiteNumber(entry.limit)
      const entryUnit = nonEmptyString(entry.unit, 32)
      const entryResetsAt = nonEmptyString(entry.resetsAt)
      windows.push({
        product,
        usedPercent: entryPercent,
        isPrimary: false,
        ...(entryPeriod ? { periodType: entryPeriod } : {}),
        ...(entryScopeId ? { scopeId: entryScopeId } : {}),
        ...(entryScopeLabel ? { scopeLabel: entryScopeLabel } : {}),
        ...(entryUsed === undefined ? {} : { used: entryUsed }),
        ...(entryLimit === undefined ? {} : { limit: entryLimit }),
        ...(entryUnit ? { unit: entryUnit } : {}),
        ...(entryResetsAt ? { resetsAt: entryResetsAt } : {}),
      })
    }
  }
  const rawReset = recordOf(raw.resetCredits)
  const availableCount = finiteNumber(rawReset?.availableCount)
  const resetCredits: AccountResetCredits | undefined =
    availableCount !== undefined && Number.isInteger(availableCount) && availableCount > 0
      ? {
          availableCount,
          ...(nonEmptyString(rawReset?.nextExpiresAt)
            ? { nextExpiresAt: nonEmptyString(rawReset?.nextExpiresAt) }
            : {}),
        }
      : undefined
  return {
    periodType,
    usedPercent,
    windows,
    ...(used === undefined ? {} : { used }),
    ...(limit === undefined ? {} : { limit }),
    ...(unit ? { unit } : {}),
    ...(label ? { label } : {}),
    ...(resetsAt ? { resetsAt } : {}),
    ...(resetCredits ? { resetCredits } : {}),
  }
}

function parseAccountBalance(value: unknown): AccountBalance | undefined {
  const raw = recordOf(value)
  if (!raw) return undefined
  const amount = finiteNumber(raw.amount)
  const currency = nonEmptyString(raw.currency, 8)
  if (amount === undefined || !currency) return undefined
  const label = nonEmptyString(raw.label, 128)
  return {
    amount,
    currency,
    ...(label ? { label } : {}),
  }
}

export function usageInspectionOf(value: unknown): UsageInspection {
  const envelope = recordOf(value)
  const usage = usageOf(value)
  const accountCredits = parseAccountCredits(envelope?.accountCredits)
  const accountBalance = parseAccountBalance(envelope?.accountBalance)
  const accountCreditsSupported =
    typeof envelope?.accountCreditsSupported === 'boolean'
      ? envelope.accountCreditsSupported
      : undefined
  return {
    usage,
    ...(accountCredits ? { accountCredits } : {}),
    ...(accountBalance ? { accountBalance } : {}),
    ...(accountCreditsSupported === undefined ? {} : { accountCreditsSupported }),
  }
}

export interface TokenPart {
  kind: 'input' | 'uncachedInput' | 'cacheRead' | 'cacheWrite' | 'output'
  value: number
}

export function tokenParts(usage: Usage | null): TokenPart[] {
  const input = finiteNumber(usage?.inputTokens)
  const output = finiteNumber(usage?.outputTokens)
  if (input === undefined || output === undefined) return []
  const read = finiteNumber(usage?.cachedInputTokens)
  const write = finiteNumber(usage?.cacheWriteInputTokens)
  if (read !== undefined && write !== undefined) {
    const cached = read + write
    if (cached <= input) {
      return [
        { kind: 'uncachedInput', value: input - cached },
        { kind: 'cacheRead', value: read },
        { kind: 'cacheWrite', value: write },
        { kind: 'output', value: output },
      ]
    }
    const total = finiteNumber(usage?.totalTokens)
    if (total !== undefined && total - output - cached >= 0) {
      return [
        { kind: 'uncachedInput', value: total - output - cached },
        { kind: 'cacheRead', value: read },
        { kind: 'cacheWrite', value: write },
        { kind: 'output', value: output },
      ]
    }
  }
  return [
    { kind: 'input', value: input },
    { kind: 'output', value: output },
  ]
}

export function occupancyOf(
  usage: Usage | null,
): { used?: number; capacity?: number; percent: number } | null {
  const used = finiteNumber(usage?.contextUsedTokens)
  const rawCapacity = finiteNumber(usage?.contextWindowTokens)
  const capacity = rawCapacity === 0 ? undefined : rawCapacity
  const percent =
    finiteNumber(usage?.contextUsagePercent) ??
    (used !== undefined && capacity !== undefined ? (used / capacity) * 100 : undefined)
  if (percent === undefined) return null
  return {
    percent,
    ...(used === undefined ? {} : { used }),
    ...(capacity === undefined ? {} : { capacity }),
  }
}

export function appendSample(
  samples: readonly Sample[],
  usage: Usage | null,
  time: number,
): Sample[] {
  const occupancy = occupancyOf(usage)
  if (occupancy === null || !Number.isFinite(time)) return [...samples]
  const previous = samples.at(-1)
  if (
    previous?.percent === occupancy.percent &&
    previous.used === occupancy.used &&
    previous.capacity === occupancy.capacity
  )
    return [...samples]
  return [...samples, { time, ...occupancy }].slice(-120)
}

export function samplePath(samples: readonly Sample[], width = 600, height = 120): string {
  const first = samples[0]
  if (first === undefined) return ''
  const duration = Math.max(1, (samples.at(-1)?.time ?? first.time) - first.time)
  return samples
    .map((sample, index) => {
      const x = samples.length === 1 ? width / 2 : ((sample.time - first.time) / duration) * width
      const y = height - (Math.min(100, sample.percent) / 100) * height
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
}
