import { memo, type ReactElement } from 'react'
import { fmt } from '../client/format.ts'
import type { SessionRow } from './api.ts'
import { formatUsd } from './format.ts'
import type { ThreadGroupMembership } from './groups.ts'
import { HarnessIcon, resolveHarnessDescriptor, type HarnessResolver } from './harness.tsx'
import type { Translate } from './i18n.ts'
import { occupancyOf, type Usage } from './model.ts'
import { dateKeyOf, workspaceLabelOf } from './overview-model.ts'

function relationLabel(row: SessionRow, t: Translate): string | null {
  if (row.origin === 'subagent') return t('relationSubagent')
  if (row.handoff) return t('relationHandoff')
  if (row.forkParentId) return t('relationFork')
  if (row.treeParentId) return t('relationTree')
  return null
}

function formatDateShort(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms)) return ''
  return dateKeyOf(ms)
}

function MiniRing({
  percent,
  used,
  noLabel,
}: {
  percent: number | null
  used?: number
  noLabel: string
}): ReactElement {
  const radius = 23
  const circumference = 2 * Math.PI * radius
  const clamped = percent === null ? 0 : Math.min(100, Math.max(0, percent))
  const dash = (clamped / 100) * circumference
  const tone =
    percent === null
      ? 'is-none'
      : percent >= 85
        ? 'is-danger'
        : percent >= 65
          ? 'is-warn'
          : 'is-normal'
  return (
    <div className={`ch-mini-ring ${tone}`} aria-hidden="true">
      <svg viewBox="0 0 60 60">
        <circle
          cx="30"
          cy="30"
          r={radius}
          className="ch-mini-ring-track"
          strokeDasharray={percent === null ? '3 3' : undefined}
        />
        {percent !== null && (
          <circle
            cx="30"
            cy="30"
            r={radius}
            className="ch-mini-ring-fill"
            strokeDasharray={`${dash.toFixed(1)} ${circumference.toFixed(1)}`}
          />
        )}
      </svg>
      <div className="ch-mini-ring-center">
        <b>{used !== undefined ? fmt(used) : percent === null ? '—' : `${Math.round(percent)}%`}</b>
        <span>{percent === null ? noLabel : `${percent.toFixed(1)}%`}</span>
      </div>
    </div>
  )
}

export const OverviewSessionCard = memo(function OverviewSessionCard({
  row,
  usage,
  isSelected,
  isCompared,
  groupMemberships,
  harnessResolver,
  onSelect,
  onToggleCompare,
  t,
}: {
  row: SessionRow
  usage: Usage | null
  isSelected: boolean
  isCompared: boolean
  groupMemberships?: readonly ThreadGroupMembership[]
  harnessResolver?: HarnessResolver
  onSelect: (id: string) => void
  onToggleCompare: (id: string) => void
  t: Translate
}): ReactElement {
  const occ = occupancyOf(usage)
  const ws = workspaceLabelOf(row.cwd)
  const rel = relationLabel(row, t)
  const harnessDesc = resolveHarnessDescriptor(row.harness, row.harnessName, harnessResolver)
  const cacheRate = usage?.cacheHitRatePercent ?? usage?.sessionCacheHitRatePercent
  return (
    <article
      className={`ch-overview-card ${isSelected ? 'is-selected' : ''} ${isCompared ? 'is-compared' : ''}`}
    >
      <div className="ch-ov-card-head">
        <button
          type="button"
          className="ch-ov-card-title-btn"
          title={row.title || row.id}
          onClick={() => onSelect(row.id)}
        >
          <strong>{row.title || row.id}</strong>
        </button>
        <div className="ch-ov-card-right">
          {row.updatedAt !== undefined && (
            <span className="ch-ov-card-date">{formatDateShort(row.updatedAt)}</span>
          )}
          <button
            type="button"
            className={`ch-compare-pin ${isCompared ? 'is-active' : ''}`}
            aria-pressed={isCompared}
            title={t('compareHint')}
            onClick={() => onToggleCompare(row.id)}
          >
            {t(isCompared ? 'compareSelected' : 'compareToggle')}
          </button>
        </div>
      </div>
      <div className="ch-ov-card-tags">
        {ws && <span className="ch-meta-tag is-ws">{ws}</span>}
        <span className="ch-meta-tag ch-harness-tag">
          <HarnessIcon icon={harnessDesc.icon} size={12} />
          {harnessDesc.name}
        </span>
        {row.roleName && <span className="ch-meta-tag">{row.roleName}</span>}
        {groupMemberships &&
          groupMemberships.slice(0, 2).map((membership) => (
            <span
              key={membership.room.roomId}
              className="ch-meta-tag is-group-mode"
              title={`${t('groupBadge')}: ${membership.room.title}`}
            >
              {t('groupBadge')} · {membership.room.title}
              {membership.isLeader ? ` (${t('groupLeader')})` : ''}
            </span>
          ))}
        {row.running && (
          <span className="ch-dot-pill">
            <i className="ch-state-dot is-running" />
            {t('statusRunning')}
          </span>
        )}
        {isSelected && <span className="ch-meta-tag is-current">{t('currentSession')}</span>}
        {rel && (
          <span className="ch-dot-pill">
            <i className="is-event" />
            {rel}
          </span>
        )}
      </div>
      <button type="button" className="ch-ov-card-body" onClick={() => onSelect(row.id)}>
        <MiniRing percent={occ ? occ.percent : null} used={occ?.used} noLabel={t('noTelemetryYet')} />
        <div className="ch-ov-kv">
          <div className="ch-ov-kv-row">
            <span>{t('context')}</span>
            <b>
              {occ?.used !== undefined && occ.capacity !== undefined
                ? `${fmt(occ.used)} / ${fmt(occ.capacity)}`
                : occ
                  ? `${occ.percent.toFixed(1)}%`
                  : '—'}
            </b>
          </div>
          <div className="ch-ov-kv-row">
            <span>{t('total')}</span>
            <b>{fmt(usage?.totalTokens)}</b>
          </div>
          <div className="ch-ov-kv-row">
            <span>{t('cost')}</span>
            <b>
              {usage?.totalCostUsd === undefined
                ? '—'
                : `${(usage.unpricedModels?.length ?? 0) > 0 ? '≥ ' : ''}${formatUsd(usage.totalCostUsd)}`}
            </b>
          </div>
          <div className="ch-ov-kv-row">
            <span>{usage?.cacheHitRatePercent !== undefined ? t('cacheHit') : t('avgCache')}</span>
            <b>{cacheRate === undefined ? '—' : `${cacheRate.toFixed(1)}%`}</b>
          </div>
        </div>
      </button>
    </article>
  )
})
