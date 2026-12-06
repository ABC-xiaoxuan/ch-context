import { memo, type ReactElement } from 'react'
import { fmt } from '../client/format.ts'
import { Card } from './components.tsx'
import { activeGroupMembers, type GroupRoom } from './groups.ts'
import { HarnessIcon, resolveHarnessDescriptor, type HarnessResolver } from './harness.tsx'
import type { Translate } from './i18n.ts'
import { dateKeyOf, workspaceLabelOf } from './overview-model.ts'

export const GroupOverviewSection = memo(function GroupOverviewSection({
  rooms,
  harnessResolver,
  onSelectGroup,
  t,
}: {
  rooms: readonly GroupRoom[]
  harnessResolver?: HarnessResolver
  onSelectGroup: (roomId: string) => void
  t: Translate
}): ReactElement | null {
  if (rooms.length === 0) return null
  return (
    <Card
      title={t('groupChatsTitle')}
      className="ch-ov-groups-card"
      aside={
        <span className="ch-card-rate">
          <b>{rooms.length}</b> {t('groupBadge')}
        </span>
      }
    >
      <div className="ch-ov-groups-grid">
        {rooms.map((room) => {
          const members = activeGroupMembers(room)
          const leader = room.leaderMemberId
            ? members.find((member) => member.memberId === room.leaderMemberId)
            : undefined
          const ws = workspaceLabelOf(room.defaultCwd)
          const updatedTs = Date.parse(room.updatedAt)
          return (
            <button
              key={room.roomId}
              type="button"
              className="ch-ov-group-card"
              data-overview-group-id={room.roomId}
              onClick={() => onSelectGroup(room.roomId)}
            >
              <div className="ch-ov-group-head">
                <b title={room.title}>{room.title}</b>
                <span className="ch-meta-tag is-group-mode">
                  {leader ? t('groupModeLeader') : t('groupModeP2p')}
                </span>
              </div>
              <div className="ch-ov-group-avatars">
                {members.slice(0, 5).map((member) => {
                  const desc = resolveHarnessDescriptor(
                    member.harnessId,
                    undefined,
                    harnessResolver,
                  )
                  return (
                    <span key={member.memberId} className="ch-ov-group-chip">
                      <HarnessIcon icon={desc.icon} size={11} />
                      <span>{member.displayName}</span>
                    </span>
                  )
                })}
                {members.length > 5 && (
                  <span className="ch-ov-group-chip">+{members.length - 5}</span>
                )}
              </div>
              <div className="ch-ov-group-foot">
                <span>
                  {[
                    ws,
                    room.remote ? `${t('groupRemote')} · ${room.remote.displayName}` : null,
                    room.relayPaused ? t('groupRelayPaused') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || `${members.length} ${t('groupMembersLabel')}`}
                </span>
                <span>
                  {fmt(room.lastSeq)} msg · v{room.memoryVersion}
                  {Number.isFinite(updatedTs) ? ` · ${dateKeyOf(updatedTs)}` : ''}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </Card>
  )
})
