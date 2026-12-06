const credits = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })

export function previewLine(text: string, limit = 160): string {
  return (text.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '')
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .slice(0, limit)
}

export function formatUsd(value: number): string {
  return `$${value > 0 && value < 0.0001 ? value.toPrecision(2) : value.toFixed(value >= 1 ? 2 : 4)}`
}

export function formatCredits(value: number): string {
  return value > 0 && value < 0.0001 ? '<0.0001' : credits.format(value)
}

export function formatCurrencyAmount(amount: number, currency: string): string {
  const code = currency.trim().toUpperCase()
  const formatted = amount.toFixed(amount >= 1 ? 2 : 4).replace(/\.?0+$/u, (match) =>
    match.startsWith('.') ? '' : match,
  )
  const display = amount >= 1 ? amount.toFixed(2) : formatted
  if (code === 'USD') return `$${display}`
  if (code === 'CNY') return `¥${display}`
  if (code === 'EUR') return `€${display}`
  return `${code} ${display}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/u, '')} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/u, '')} MB`
}

export function formatResetCountdown(
  value: string | number | undefined,
  locale: string,
  nowMs: number = Date.now(),
): string | null {
  if (value === undefined) return null
  const timestamp = typeof value === 'number' ? value * 1_000 : Date.parse(value)
  if (!Number.isFinite(timestamp)) return null
  const minutes = Math.max(0, Math.ceil((timestamp - nowMs) / 60_000))
  const zh = locale === 'zh-CN' || locale.startsWith('zh')
  if (minutes === 0) return zh ? '即将重置' : 'Resets soon'
  if (minutes >= 1_440) {
    const days = Math.floor(minutes / 1_440)
    const hours = Math.floor((minutes % 1_440) / 60)
    if (zh) return hours > 0 ? `${days}天${hours}小时后重置` : `${days}天后重置`
    return hours > 0 ? `Resets in ${days}d ${hours}h` : `Resets in ${days}d`
  }
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hours > 0) {
    if (zh) return mins > 0 ? `${hours}小时${mins}分后重置` : `${hours}小时后重置`
    return mins > 0 ? `Resets in ${hours}h ${mins}m` : `Resets in ${hours}h`
  }
  return zh ? `${mins}分钟后重置` : `Resets in ${mins}m`
}
