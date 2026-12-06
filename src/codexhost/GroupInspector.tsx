import { memo, useCallback, useMemo, useState, type ReactElement } from 'react'
import { fmt } from '../client/format.ts'
import { Card, Icon } from './components.tsx'
import { formatBytes, formatUsd } from './format.ts'
import {
  DEFAULT_GROUP_MEMORY_MAX_BYTES,
  activeGroupMembers,
  aggregateGroupUsage,
  effectiveGroupHopLimit,
  isLocalInspectableMember,
  summarizeGroupDelivery,
  utf8ByteLength,
  type GroupMember,
  type GroupMemorySnapshot,
  type GroupMessage,
  type GroupRoom,
} from './groups.ts'
import { HarnessIcon, resolveHarnessDescriptor, type HarnessResolver } from './harness.tsx'
import type { Translate } from './i18n.ts'
import { occupancyOf, type Usage } from './model.ts'
import { workspaceLabelOf } from './overview-model.ts'

function contextTone(percent: number | null): 'is-danger' | 'is-warn' | 'is-ok' {
  if (percent === null) return 'is-ok'
  if (percent >= 85) return 'is-danger'
  if (percent >= 65) return 'is-warn'
  return 'is-ok'
}

function formatDurationMs(ms: number): string {
  if (ms < 1_000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1).replace(/\.0$/u, '')}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1_000)
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
}

function formatShortTime(iso: string): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ''
  try {
    return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export const GroupInspector = memo(function GroupInspector({
  room,
  messages,
  hasMore,
  memory,
  memoryLoading,
  loading,
  loadingOlder,
  error,
  memberUsage,
  memberUsageLoading,
  harnessResolver,
  onInspectMember,
  onOpenMemberThread,
  onLoadEarlier,
  onRetry,
  t,
}: {
  room: GroupRoom | null
  messages: readonly GroupMessage[]
  hasMore: boolean
  memory: GroupMemorySnapshot | null
  memoryLoading: boolean
  loading: boolean
  loadingOlder: boolean
  error: string | null
  memberUsage: ReadonlyMap<string, Usage | null>
  memberUsageLoading: boolean
  harnessResolver?: HarnessResolver
  onInspectMember: (member: GroupMember) => void
  onOpenMemberThread?: (threadId: string) => void
  onLoadEarlier: () => void
  onRetry: () => void
  t: Translate
}): ReactElement {
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [timelineOpen, setTimelineOpen] = useState(true)
  const [copiedMemory, setCopiedMemory] = useState(false)

  const members = useMemo(() => (room ? activeGroupMembers(room) : []), [room])
  const memberById = useMemo(
    () => new Map(members.map((member) => [member.memberId, member])),
    [members],
  )
  const aggregate = useMemo(
    () => (room ? aggregateGroupUsage(room, memberUsage) : null),
    [room, memberUsage],
  )

  const speakerCounts = useMemo(() => {
    const counts = new Map<string, { messages: number; totalDurationMs: number; timed: number }>()
    for (const msg of messages) {
      if (msg.senderType !== 'agent' || !msg.senderMemberId) continue
      const prev = counts.get(msg.senderMemberId) ?? { messages: 0, totalDurationMs: 0, timed: 0 }
      prev.messages += 1
      if (msg.durationMs !== undefined) {
        prev.totalDurationMs += msg.durationMs
        prev.timed += 1
      }
      counts.set(msg.senderMemberId, prev)
    }
    return counts
  }, [messages])

  const copyMemory = useCallback(async () => {
    if (!memory?.content) return
    try {
      await navigator.clipboard.writeText(memory.content)
      setCopiedMemory(true)
      setTimeout(() => setCopiedMemory(false), 1600)
    } catch {}
  }, [memory])

  if (error && !room) {
    return (
      <div className="ch-group-inspector">
        <div className="ch-error" role="alert">
          <span>{error}</span>
          <button type="button" className="ch-mini-button" onClick={onRetry}>
            {t('retry')}
          </button>
        </div>
      </div>
    )
  }

  if (loading && !room) {
    return (
      <div className="ch-group-inspector">
        <div className="ch-group-kpis">
          <div className="ch-skeleton ch-group-skel" />
          <div className="ch-skeleton ch-group-skel" />
          <div className="ch-skeleton ch-group-skel" />
          <div className="ch-skeleton ch-group-skel" />
        </div>
      </div>
    )
  }

  if (!room || !aggregate) {
    return (
      <div className="ch-empty">
        <Icon size={28} />
        <h2>{t('groupNotFound')}</h2>
        <p>{t('groupRoomUnavailable')}</p>
      </div>
    )
  }

  const leaderMember = room.leaderMemberId ? memberById.get(room.leaderMemberId) : undefined
  const pinnedReplyMember = room.unmentionedMemberId
    ? memberById.get(room.unmentionedMemberId)
    : undefined
  const policyLabel = pinnedReplyMember
    ? `${t('groupPolicyPinned')} ${pinnedReplyMember.displayName}`
    : room.unmentionedPolicy === 'last_speaker'
      ? t('groupPolicyLastSpeaker')
      : room.unmentionedPolicy === 'all'
        ? t('groupPolicyAll')
        : t('groupPolicyNone')
  const hopLimit = effectiveGroupHopLimit(room)
  const mutedCount = members.filter((member) => member.status === 'muted').length
  const hiddenCount = members.filter((member) => member.showInSidebar === false).length
  const memoryMaxBytes = room.memoryMaxBytes ?? DEFAULT_GROUP_MEMORY_MAX_BYTES
  const memoryBytes = memory ? utf8ByteLength(memory.content) : 0
  const memoryPct = memory ? Math.min(100, Math.round((memoryBytes / memoryMaxBytes) * 100)) : 0
  const peakTone = contextTone(aggregate.peakPercent)
  const workspace = workspaceLabelOf(room.defaultCwd)

  return (
    <div className="ch-group-inspector">
      <div className="ch-group-banner">
        <div className="ch-group-banner-top">
          <div className="ch-group-title-row">
            <h2 className="ch-group-title" title={room.title}>
              {room.title}
            </h2>
            <span className="ch-meta-tag is-group-mode">
              {leaderMember ? `${t('groupModeLeader')} · ${leaderMember.displayName}` : t('groupModeP2p')}
            </span>
            {room.remote && (
              <span className="ch-meta-tag">
                {t('groupRemote')} · {room.remote.displayName}
              </span>
            )}
            {room.relayPaused && <span className="ch-meta-tag is-warn">{t('groupRelayPaused')}</span>}
            {!room.allowAgentMentions && <span className="ch-meta-tag">{t('groupRelayOff')}</span>}
          </div>
        </div>
        <div className="ch-group-meta-line">
          {workspace && (
            <span className="ch-group-meta-chip" title={room.defaultCwd}>
              {workspace}
            </span>
          )}
          <span className="ch-group-meta-chip">{policyLabel}</span>
          {room.allowAgentMentions && (
            <span className="ch-group-meta-chip">
              {hopLimit === 0
                ? t('groupRelayUnlimited')
                : `${t('groupRelayMaxHops')}: ${hopLimit}`}
            </span>
          )}
          <span className="ch-group-meta-chip">
            {t('groupRosterLabel')} v{room.rosterVersion}
          </span>
        </div>
      </div>

      <div className="ch-group-kpis">
        <div className={`ch-ov-kpi ch-group-kpi ${peakTone}`}>
          <small>{t('groupPeakContext')}</small>
          <strong>
            {aggregate.peakPercent !== null ? `${aggregate.peakPercent.toFixed(1)}%` : '—'}
          </strong>
          <div className="ch-ov-sub">
            {aggregate.peakMember
              ? `${aggregate.peakMember.displayName}${
                  aggregate.peakUsedTokens !== undefined && aggregate.peakWindowTokens !== undefined
                    ? ` · ${fmt(aggregate.peakUsedTokens)} / ${fmt(aggregate.peakWindowTokens)}`
                    : ''
                }`
              : memberUsageLoading
                ? t('loading')
                : t('unavailable')}
          </div>
        </div>

        <div className="ch-ov-kpi ch-group-kpi">
          <small>{t('groupMembersLabel')}</small>
          <strong>{aggregate.activeMembers}</strong>
          <div className="ch-ov-sub">
            {[
              mutedCount > 0 ? `${mutedCount} ${t('groupMuted')}` : `${aggregate.activeMembers} ${t('groupActive')}`,
              hiddenCount > 0 ? `${hiddenCount} ${t('groupHiddenInSidebar')}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>

        <div className="ch-ov-kpi ch-group-kpi">
          <small>{t('groupAggregateUsage')}</small>
          <strong>
            {aggregate.totalCostUsd !== null
              ? `${aggregate.hasUnpriced ? '≥' : ''}${formatUsd(aggregate.totalCostUsd)}`
              : aggregate.totalTokens !== null
                ? fmt(aggregate.totalTokens)
                : '—'}
          </strong>
          <div className="ch-ov-sub">
            {aggregate.localInspectableMembers === 0
              ? t('groupRemote')
              : [
                  aggregate.totalTokens !== null ? `${fmt(aggregate.totalTokens)} tok` : null,
                  `${aggregate.reportedMembers}/${aggregate.localInspectableMembers}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </div>
        </div>

        <div className="ch-ov-kpi ch-group-kpi">
          <small>{t('groupMessagesMemory')}</small>
          <strong>{fmt(room.lastSeq)}</strong>
          <div className="ch-ov-sub">
            {room.memoryVersion > 0
              ? `${t('groupMemoryTitle')} v${room.memoryVersion}${
                  memory ? ` · ${formatBytes(memoryBytes)}/${formatBytes(memoryMaxBytes)}` : ''
                }`
              : `${t('groupMemoryTitle')} v0`}
          </div>
        </div>
      </div>

      <Card
        title={t('groupMembersSection')}
        className="ch-group-members-card"
        aside={
          <span className="ch-card-rate">
            <b>{members.length}</b> {t('groupMembersLabel')}
          </span>
        }
      >
        <div className="ch-group-member-list">
          {members.map((member) => {
            const desc = resolveHarnessDescriptor(member.harnessId, undefined, harnessResolver)
            const isLeader = room.leaderMemberId === member.memberId
            const inspectable = isLocalInspectableMember(room, member)
            const usage = inspectable ? (memberUsage.get(member.threadId) ?? null) : null
            const occ = occupancyOf(usage)
            const tone = contextTone(occ?.percent ?? null)
            const delivery = summarizeGroupDelivery(room, member)
            const speak = speakerCounts.get(member.memberId)
            const avgMs =
              speak && speak.timed > 0 ? Math.round(speak.totalDurationMs / speak.timed) : undefined
            return (
              <div
                key={member.memberId}
                className={`ch-group-member-row ${member.status === 'muted' ? 'is-muted' : ''}`}
                data-group-member-id={member.memberId}
              >
                <div className="ch-group-member-head">
                  <div className="ch-group-member-id">
                    <span className="ch-group-member-icon">
                      <HarnessIcon icon={desc.icon} size={14} />
                    </span>
                    <b className="ch-group-member-name" title={member.displayName}>
                      {member.displayName}
                    </b>
                    {isLeader && <span className="ch-meta-tag is-leader">{t('groupLeader')}</span>}
                    {member.roleSnapshot?.name && (
                      <span className="ch-meta-tag">{member.roleSnapshot.name}</span>
                    )}
                    {member.status === 'muted' && (
                      <span className="ch-meta-tag is-muted">{t('groupMuted')}</span>
                    )}
                  </div>
                  <div className="ch-group-member-actions">
                    {inspectable && (
                      <button
                        type="button"
                        className="ch-mini-button ch-group-inspect-btn"
                        onClick={() => onInspectMember(member)}
                      >
                        {t('groupInspectMember')}
                      </button>
                    )}
                    {onOpenMemberThread && (
                      <button
                        type="button"
                        className="ch-mini-button"
                        title={t('groupOpenThread')}
                        onClick={() => onOpenMemberThread(member.threadId)}
                      >
                        ↗
                      </button>
                    )}
                  </div>
                </div>

                {inspectable ? (
                  <div className={`ch-group-member-meter ${tone}`}>
                    <div className="ch-group-meter-bar">
                      <i style={{ width: `${Math.min(100, occ?.percent ?? 0)}%` }} />
                    </div>
                    <span className="ch-group-meter-val">
                      <b>{occ ? `${occ.percent.toFixed(1)}%` : '—'}</b>
                      {occ?.used !== undefined && occ.capacity !== undefined && (
                        <small>
                          {fmt(occ.used)} / {fmt(occ.capacity)}
                        </small>
                      )}
                    </span>
                  </div>
                ) : (
                  <p className="ch-note ch-group-remote-note">{t('groupRemoteMemberNote')}</p>
                )}

                <div className="ch-group-member-foot">
                  <span>{desc.name}</span>
                  <span>
                    {t('groupDelivered')} {delivery.deliveredSeq}/{room.lastSeq}
                    {delivery.unreadCount > 0 ? ` (+${delivery.unreadCount} ${t('groupUnread')})` : ''}
                  </span>
                  {!delivery.rosterSynced && (
                    <span className="ch-group-sync-warn">
                      {t('groupRosterLabel')} v{member.lastRosterVersion}/v{room.rosterVersion}
                    </span>
                  )}
                  {!delivery.memorySynced && (
                    <span className="ch-group-sync-warn">
                      Mem v{member.lastMemoryVersion}/v{room.memoryVersion}
                    </span>
                  )}
                  {usage?.totalCostUsd !== undefined && (
                    <span>
                      {usage.unpricedModels?.length ? '≥' : ''}
                      {formatUsd(usage.totalCostUsd)}
                    </span>
                  )}
                  {speak && (
                    <span>
                      {speak.messages} msg
                      {avgMs !== undefined ? ` · ~${formatDurationMs(avgMs)}` : ''}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card
        title={t('groupMemoryTitle')}
        className="ch-group-memory-card"
        aside={
          <div className="ch-group-card-aside">
            <span className="ch-meta-tag">v{room.memoryVersion}</span>
            {memory && (
              <span className="ch-group-mem-bytes">
                {formatBytes(memoryBytes)} / {formatBytes(memoryMaxBytes)} ({memoryPct}%)
              </span>
            )}
            {memory?.content && (
              <button
                type="button"
                className="ch-mini-button"
                onClick={() => {
                  void copyMemory()
                }}
              >
                {copiedMemory ? t('copied') : t('groupMemoryCopy')}
              </button>
            )}
            {room.memoryVersion > 0 && (
              <button
                type="button"
                className="ch-mini-button"
                aria-expanded={memoryOpen}
                onClick={() => setMemoryOpen((open) => !open)}
              >
                {memoryOpen ? '▴' : '▾'}
              </button>
            )}
          </div>
        }
      >
        {room.memoryVersion === 0 ? (
          <p className="ch-note">{t('groupMemoryEmpty')}</p>
        ) : memoryLoading && !memory ? (
          <div className="ch-skeleton ch-group-skel" />
        ) : memory ? (
          <>
            <div className="ch-group-mem-bar">
              <i style={{ width: `${memoryPct}%` }} />
            </div>
            {memoryOpen && (
              <pre className="ch-source-text ch-group-memory-body">
                <code>{memory.content}</code>
              </pre>
            )}
          </>
        ) : (
          <p className="ch-note">{t('unavailable')}</p>
        )}
      </Card>

      <Card
        title={t('groupMessagesTitle')}
        className="ch-group-timeline-card"
        aside={
          <div className="ch-group-card-aside">
            <span className="ch-card-rate">
              <b>{messages.length}</b>/{room.lastSeq}
            </span>
            <button
              type="button"
              className="ch-mini-button"
              aria-expanded={timelineOpen}
              onClick={() => setTimelineOpen((open) => !open)}
            >
              {timelineOpen ? '▴' : '▾'}
            </button>
          </div>
        }
      >
        {timelineOpen && (
          <>
            {hasMore && (
              <div className="ch-group-load-earlier">
                <button
                  type="button"
                  className="ch-mini-button"
                  disabled={loadingOlder}
                  onClick={onLoadEarlier}
                >
                  {loadingOlder ? t('loading') : t('groupLoadEarlier')}
                </button>
              </div>
            )}
            {messages.length === 0 ? (
              <p className="ch-note">{t('groupMessagesEmpty')}</p>
            ) : (
              <div className="ch-group-msg-list">
                {messages.slice(-40).map((msg) => {
                  const senderMember = msg.senderMemberId
                    ? memberById.get(msg.senderMemberId)
                    : undefined
                  const senderLabel =
                    msg.senderType === 'user'
                      ? t('groupSenderUser')
                      : msg.senderType === 'system'
                        ? t('groupSenderSystem')
                        : senderMember?.displayName ?? msg.senderName ?? msg.senderHandle ?? 'Agent'
                  const canInspectSender =
                    senderMember !== undefined && isLocalInspectableMember(room, senderMember)
                  const excerpt =
                    msg.content.length > 220 ? `${msg.content.slice(0, 220)}…` : msg.content
                  return (
                    <div
                      key={msg.messageId}
                      className={`ch-group-msg-row is-${msg.senderType}`}
                      data-group-seq={msg.seq}
                    >
                      <div className="ch-group-msg-head">
                        <span className="ch-group-msg-seq">#{msg.seq}</span>
                        <b className="ch-group-msg-sender">{senderLabel}</b>
                        {msg.hopCount > 0 && (
                          <span className="ch-meta-tag">
                            {t('groupHopLabel')} {msg.hopCount}
                          </span>
                        )}
                        {msg.mentionAll && <span className="ch-meta-tag">@all</span>}
                        {msg.mentionedMemberIds.length > 0 && !msg.mentionAll && (
                          <span className="ch-meta-tag">@{msg.mentionedMemberIds.length}</span>
                        )}
                        {msg.durationMs !== undefined && (
                          <span className="ch-group-msg-meta">
                            {formatDurationMs(msg.durationMs)}
                          </span>
                        )}
                        <span className="ch-group-msg-time">{formatShortTime(msg.createdAt)}</span>
                        {canInspectSender && senderMember && (
                          <button
                            type="button"
                            className="ch-mini-button ch-group-msg-jump"
                            onClick={() => onInspectMember(senderMember)}
                          >
                            {t('groupInspectMember')}
                          </button>
                        )}
                      </div>
                      <p className="ch-group-msg-text">{excerpt}</p>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  )
})
