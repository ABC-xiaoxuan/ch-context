import { memo, useMemo, type ReactElement } from 'react'
import { fmt } from '../client/format.ts'
import { Card } from './components.tsx'
import { formatUsd } from './format.ts'
import { HarnessIcon, resolveHarnessDescriptor, type HarnessResolver } from './harness.tsx'
import type { Translate } from './i18n.ts'
import { workspaceLabelOf } from './overview-model.ts'
import {
  statisticsCacheHitRate,
  type HostUsageStatistics,
  type UsageStatisticsRange,
} from './usage-statistics.ts'

const RANGES: readonly UsageStatisticsRange[] = ['today', '7d', '30d', '90d', 'all']

const BAR_COLORS = [
  'var(--ch-blue)',
  'var(--ch-teal)',
  'var(--ch-indigo)',
  'var(--ch-green)',
  'var(--ch-purple)',
  'var(--ch-amber)',
]

export const HostStatsPanel = memo(function HostStatsPanel({
  range,
  onRangeChange,
  stats,
  loading,
  error,
  harnessResolver,
  onRetry,
  t,
}: {
  range: UsageStatisticsRange
  onRangeChange: (next: UsageStatisticsRange) => void
  stats: HostUsageStatistics | null
  loading: boolean
  error: string | null
  harnessResolver?: HarnessResolver
  onRetry: () => void
  t: Translate
}): ReactElement {
  const rangeLabels: Record<UsageStatisticsRange, string> = {
    today: t('dateRangeToday'),
    '7d': t('dateRange7d'),
    '30d': t('dateRange30d'),
    '90d': t('dateRange90d'),
    all: t('dateRangeAll'),
  }

  const dailyBars = useMemo(() => {
    if (!stats || stats.daily.length === 0) return []
    const byDate = new Map<string, { date: string; tokens: number; costUsd: number; requests: number }>()
    for (const entry of stats.daily) {
      const prev = byDate.get(entry.date)
      const tokens = entry.inputTokens + entry.outputTokens
      if (prev) {
        prev.tokens += tokens
        prev.costUsd += entry.costUsd
        prev.requests += entry.requests
      } else {
        byDate.set(entry.date, {
          date: entry.date,
          tokens,
          costUsd: entry.costUsd,
          requests: entry.requests,
        })
      }
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-30)
  }, [stats])

  const maxDailyTokens = useMemo(
    () => Math.max(1, ...dailyBars.map((item) => item.tokens)),
    [dailyBars],
  )

  const topModels = useMemo(() => {
    if (!stats) return []
    return [...stats.byModel]
      .sort((a, b) => b.costUsd - a.costUsd || b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens))
      .slice(0, 5)
  }, [stats])

  const topHarnesses = useMemo(() => {
    if (!stats) return []
    return [...stats.byHarness]
      .sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests)
      .slice(0, 5)
  }, [stats])

  const topProjects = useMemo(() => {
    if (!stats) return []
    return [...stats.byProject]
      .sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests)
      .slice(0, 5)
  }, [stats])

  const totalTokens = stats ? stats.totals.inputTokens + stats.totals.outputTokens : 0
  const cacheHit = stats ? statisticsCacheHitRate(stats.totals) : null

  return (
    <Card
      title={t('hostStatsTitle')}
      className="ch-host-stats-card"
      aside={
        <div className="ch-host-stats-aside">
          {stats && !stats.reading.complete && (
            <span className="ch-meta-tag">
              {t('hostStatsReading')} {stats.reading.read}/{stats.reading.sources}
            </span>
          )}
          <div className="ch-seg" role="group" aria-label={t('hostStatsTitle')}>
            {RANGES.map((key) => (
              <button
                key={key}
                type="button"
                className={range === key ? 'is-active' : ''}
                aria-pressed={range === key}
                onClick={() => onRangeChange(key)}
              >
                {rangeLabels[key]}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {error ? (
        <div className="ch-error" role="alert">
          <span>{error}</span>
          <button type="button" className="ch-mini-button" onClick={onRetry}>
            {t('retry')}
          </button>
        </div>
      ) : loading && !stats ? (
        <div className="ch-host-stats-kpis">
          <div className="ch-skeleton ch-host-stats-skel" />
          <div className="ch-skeleton ch-host-stats-skel" />
          <div className="ch-skeleton ch-host-stats-skel" />
          <div className="ch-skeleton ch-host-stats-skel" />
        </div>
      ) : stats ? (
        <>
          <div className="ch-host-stats-kpis">
            <div className="ch-ov-kpi">
              <small>{t('hostStatsRequests')}</small>
              <strong>{fmt(stats.totals.requests)}</strong>
              <div className="ch-ov-sub">
                {[
                  stats.totals.unpricedRequests > 0
                    ? `${fmt(stats.totals.unpricedRequests)} ${t('hostStatsUnpriced')}`
                    : null,
                  stats.totals.unmeteredRequests > 0
                    ? `${fmt(stats.totals.unmeteredRequests)} ${t('hostStatsUnmetered')}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || `${stats.from ?? '…'} → ${stats.to}`}
              </div>
            </div>
            <div className="ch-ov-kpi">
              <small>{t('hostStatsTokens')}</small>
              <strong>{fmt(totalTokens)}</strong>
              <div className="ch-ov-sub">
                {fmt(stats.totals.inputTokens)} / {fmt(stats.totals.outputTokens)}
                {stats.totals.reasoningOutputTokens > 0
                  ? ` · ${t('reasoningOutput')} ${fmt(stats.totals.reasoningOutputTokens)}`
                  : ''}
              </div>
            </div>
            <div className="ch-ov-kpi">
              <small>{t('hostStatsCost')}</small>
              <strong>
                {stats.totals.unpricedRequests > 0 && stats.totals.costUsd > 0 ? '≥ ' : ''}
                {formatUsd(stats.totals.costUsd)}
              </strong>
              <div className="ch-ov-sub">
                {stats.totals.unpricedRequests > 0 ? t('partialPrice') : t('costEstimate')}
              </div>
            </div>
            <div className="ch-ov-kpi">
              <small>{t('hostStatsCacheHit')}</small>
              <strong className={cacheHit !== null ? 'is-teal' : ''}>
                {cacheHit === null ? '—' : `${cacheHit.toFixed(1)}%`}
              </strong>
              <div className="ch-ov-sub">
                {stats.totals.cachedInputTokens > 0
                  ? `${t('cacheRead')} ${fmt(stats.totals.cachedInputTokens)}`
                  : t('unavailable')}
              </div>
            </div>
          </div>

          <div className="ch-host-stats-grid">
            {dailyBars.length > 0 && (
              <div className="ch-host-stats-box">
                <div className="ch-host-stats-box-head">
                  <b>{t('hostStatsDaily')}</b>
                  <span>
                    {dailyBars[0].date} → {dailyBars.at(-1)!.date}
                  </span>
                </div>
                <div className="ch-daily-bars" role="img" aria-label={t('hostStatsDaily')}>
                  {dailyBars.map((day) => {
                    const heightPct = Math.max(4, Math.round((day.tokens / maxDailyTokens) * 100))
                    return (
                      <div
                        key={day.date}
                        className="ch-daily-col"
                        title={`${day.date} · ${fmt(day.tokens)} tokens · ${formatUsd(day.costUsd)} · ${day.requests} req`}
                      >
                        <i style={{ height: `${heightPct}%` }} />
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {topModels.length > 0 && (
              <div className="ch-host-stats-box">
                <div className="ch-host-stats-box-head">
                  <b>{t('hostStatsByModel')}</b>
                  <span>{stats.byModel.length}</span>
                </div>
                <div className="ch-prog-list">
                  {topModels.map((entry, index) => {
                    const label =
                      entry.model === null
                        ? t('hostStatsUnknownModel')
                        : (stats.modelLabels[entry.model] ?? entry.model)
                    const entryTokens = entry.inputTokens + entry.outputTokens
                    const share = totalTokens > 0 ? Math.round((entryTokens / totalTokens) * 100) : 0
                    const color = BAR_COLORS[index % BAR_COLORS.length]
                    return (
                      <div key={entry.model ?? '__unknown__'} className="ch-prog-row is-static">
                        <i className="ch-prog-dot" style={{ background: color }} />
                        <span className="ch-prog-name" title={entry.model ?? label}>
                          {label}
                        </span>
                        <span className="ch-prog-cnt">{formatUsd(entry.costUsd)}</span>
                        <span className="ch-prog-pct">{share}%</span>
                        <i className="ch-prog-bar" style={{ width: `${share}%`, background: color }} />
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {topHarnesses.length > 0 && (
              <div className="ch-host-stats-box">
                <div className="ch-host-stats-box-head">
                  <b>{t('hostStatsByHarness')}</b>
                  <span>{stats.byHarness.length}</span>
                </div>
                <div className="ch-prog-list">
                  {topHarnesses.map((entry, index) => {
                    const descriptor = resolveHarnessDescriptor(entry.harness, undefined, harnessResolver)
                    const share =
                      stats.totals.requests > 0
                        ? Math.round((entry.requests / stats.totals.requests) * 100)
                        : 0
                    const color = BAR_COLORS[(index + 2) % BAR_COLORS.length]
                    return (
                      <div key={entry.harness} className="ch-prog-row is-static">
                        <HarnessIcon icon={descriptor.icon} size={13} />
                        <span className="ch-prog-name">{descriptor.name}</span>
                        <span className="ch-prog-cnt">{formatUsd(entry.costUsd)}</span>
                        <span className="ch-prog-pct">{share}%</span>
                        <i className="ch-prog-bar" style={{ width: `${share}%`, background: color }} />
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {topProjects.length > 0 && (
              <div className="ch-host-stats-box">
                <div className="ch-host-stats-box-head">
                  <b>{t('hostStatsByProject')}</b>
                  <span>{stats.byProject.length}</span>
                </div>
                <div className="ch-prog-list">
                  {topProjects.map((entry, index) => {
                    const label = entry.project ? (workspaceLabelOf(entry.project) ?? entry.project) : t('hostStatsNoProject')
                    const share =
                      stats.totals.requests > 0
                        ? Math.round((entry.requests / stats.totals.requests) * 100)
                        : 0
                    const color = BAR_COLORS[(index + 4) % BAR_COLORS.length]
                    return (
                      <div key={entry.project ?? '__none__'} className="ch-prog-row is-static">
                        <i className="ch-prog-dot" style={{ background: color }} />
                        <span className="ch-prog-name" title={entry.project ?? label}>
                          {label}
                        </span>
                        <span className="ch-prog-cnt">{formatUsd(entry.costUsd)}</span>
                        <span className="ch-prog-pct">{share}%</span>
                        <i className="ch-prog-bar" style={{ width: `${share}%`, background: color }} />
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
          <p className="ch-note">{t('hostStatsScope')}</p>
        </>
      ) : null}
    </Card>
  )
})
