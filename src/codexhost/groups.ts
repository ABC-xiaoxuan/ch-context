import { finiteNumber, isThreadId, occupancyOf, recordOf, type Usage } from './model.ts'

export type GroupUnmentionedPolicy = 'none' | 'last_speaker' | 'all'
export type GroupMemberStatus = 'active' | 'muted' | 'removed'

export interface GroupRoleSnapshot {
  slug?: string
  name?: string
  accentColor?: string
}

export interface GroupMember {
  memberId: string
  threadId: string
  handle: string
  displayName: string
  note?: string
  roleSlug?: string
  roleSnapshot?: GroupRoleSnapshot
  harnessId: string
  status: GroupMemberStatus
  projectless?: boolean
  showInSidebar?: boolean
  joinedAtSeq: number
  lastDeliveredSeq: number
  lastRosterVersion: number
  lastMemoryVersion: number
  createdAt: string
}

export interface GroupRoomRemoteHost {
  hostId: string
  displayName: string
  state?: string
  color?: string
  sharedMemory?: boolean
  leaderMode?: boolean
  sharedMemoryMaxBytes?: boolean
}

export interface GroupRoom {
  roomId: string
  title: string
  defaultCwd: string
  unmentionedPolicy: GroupUnmentionedPolicy
  unmentionedMemberId?: string
  leaderMemberId?: string
  leaderSyncedDefaultMember?: boolean
  allowAgentMentions: boolean
  maxAgentHops: number
  relayHopLimit?: number
  lastSeq: number
  lastSpeakerMemberId?: string
  rosterVersion: number
  memoryVersion: number
  memoryMaxBytes?: number
  humanEpoch: number
  relayPaused: boolean
  pinned: boolean
  createdAt: string
  updatedAt: string
  members: GroupMember[]
  remote?: GroupRoomRemoteHost
}

export interface GroupAttachment {
  kind: 'image' | 'file'
  attachmentId: string
  name: string
  path: string
  bytes: number
  mediaType?: string
}

export interface GroupMessage {
  roomId: string
  seq: number
  messageId: string
  senderType: 'user' | 'agent' | 'system'
  senderMemberId?: string
  senderHandle?: string
  senderName?: string
  senderThreadId?: string
  replyToSeq?: number
  content: string
  attachments?: GroupAttachment[]
  mentionedMemberIds: string[]
  mentionAll?: boolean
  hopCount: number
  durationMs?: number
  createdAt: string
}

export interface GroupRoomDetail {
  room: GroupRoom | null
  messages: GroupMessage[]
  hasMore: boolean
}

export interface GroupMemorySnapshot {
  roomId: string
  memoryVersion: number
  content: string
  updatedAt: string
}

export interface GroupDeliverySummary {
  deliveredSeq: number
  unreadCount: number
  rosterSynced: boolean
  memorySynced: boolean
}

export interface GroupUsageAggregate {
  activeMembers: number
  localInspectableMembers: number
  reportedMembers: number
  peakPercent: number | null
  peakMember?: GroupMember
  peakUsedTokens?: number
  peakWindowTokens?: number
  totalInputTokens: number | null
  totalOutputTokens: number | null
  totalTokens: number | null
  totalCostUsd: number | null
  hasUnpriced: boolean
}

export interface ThreadGroupMembership {
  room: GroupRoom
  member: GroupMember
  isLeader: boolean
  teammates: GroupMember[]
}

export interface GroupDeliveryEnvelope {
  roomId?: string
  roomTitle?: string
  you?: string
  hasRoster: boolean
  hasActivity: boolean
  memoryVersion?: number
  messageCount: number
  hasOmittedMessages: boolean
}

export const DEFAULT_GROUP_MEMORY_MAX_BYTES = 4 * 1024

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
const REMOTE_GROUP_ID_RE = /^remote:[A-Za-z0-9_-]{8,512}$/u

export function isGroupRoomId(value: unknown): value is string {
  return typeof value === 'string' && (UUID_V4_RE.test(value) || REMOTE_GROUP_ID_RE.test(value))
}

function nonBlankString(value: unknown, maxLen = 512): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 && trimmed.length <= maxLen ? trimmed : undefined
}

function nonNegInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function parseRoleSnapshot(value: unknown): GroupRoleSnapshot | undefined {
  const raw = recordOf(value)
  if (!raw) return undefined
  const slug = nonBlankString(raw.slug, 128)
  const name = nonBlankString(raw.name, 128)
  const accentColor = nonBlankString(raw.accentColor, 64)
  if (!slug && !name && !accentColor) return undefined
  return {
    ...(slug ? { slug } : {}),
    ...(name ? { name } : {}),
    ...(accentColor ? { accentColor } : {}),
  }
}

export function parseGroupMember(value: unknown): GroupMember | null {
  const raw = recordOf(value)
  if (!raw) return null
  const memberId = nonBlankString(raw.memberId, 128)
  const threadId = nonBlankString(raw.threadId, 256)
  const handle = nonBlankString(raw.handle, 128)
  const displayName = nonBlankString(raw.displayName, 256)
  const harnessId = nonBlankString(raw.harnessId, 128)
  const status = raw.status
  if (
    !memberId ||
    !threadId ||
    !handle ||
    !displayName ||
    !harnessId ||
    (status !== 'active' && status !== 'muted' && status !== 'removed')
  ) {
    return null
  }
  const joinedAtSeq = nonNegInt(raw.joinedAtSeq) ?? 0
  const lastDeliveredSeq = nonNegInt(raw.lastDeliveredSeq) ?? 0
  const lastRosterVersion = nonNegInt(raw.lastRosterVersion) ?? 0
  const lastMemoryVersion = nonNegInt(raw.lastMemoryVersion) ?? 0
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : ''
  const note = typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim().slice(0, 1000) : undefined
  const roleSlug = nonBlankString(raw.roleSlug, 128)
  const roleSnapshot = parseRoleSnapshot(raw.roleSnapshot)
  return {
    memberId,
    threadId,
    handle,
    displayName,
    ...(note ? { note } : {}),
    ...(roleSlug ? { roleSlug } : {}),
    ...(roleSnapshot ? { roleSnapshot } : {}),
    harnessId,
    status,
    ...(typeof raw.projectless === 'boolean' ? { projectless: raw.projectless } : {}),
    ...(typeof raw.showInSidebar === 'boolean' ? { showInSidebar: raw.showInSidebar } : {}),
    joinedAtSeq,
    lastDeliveredSeq,
    lastRosterVersion,
    lastMemoryVersion,
    createdAt,
  }
}

function parseRemoteHost(value: unknown): GroupRoomRemoteHost | undefined {
  const raw = recordOf(value)
  if (!raw) return undefined
  const hostId = nonBlankString(raw.hostId, 128)
  const displayName = nonBlankString(raw.displayName, 128)
  if (!hostId || !displayName) return undefined
  const state = nonBlankString(raw.state, 64)
  const color = nonBlankString(raw.color, 64)
  return {
    hostId,
    displayName,
    ...(state ? { state } : {}),
    ...(color ? { color } : {}),
    ...(typeof raw.sharedMemory === 'boolean' ? { sharedMemory: raw.sharedMemory } : {}),
    ...(typeof raw.leaderMode === 'boolean' ? { leaderMode: raw.leaderMode } : {}),
    ...(typeof raw.sharedMemoryMaxBytes === 'boolean'
      ? { sharedMemoryMaxBytes: raw.sharedMemoryMaxBytes }
      : {}),
  }
}

export function parseGroupRoom(value: unknown): GroupRoom | null {
  const raw = recordOf(value)
  if (!raw) return null
  const roomId = nonBlankString(raw.roomId, 560)
  const title = nonBlankString(raw.title, 256)
  if (!roomId || !title || !Array.isArray(raw.members)) return null
  const members: GroupMember[] = []
  for (const entry of raw.members.slice(0, 128)) {
    const member = parseGroupMember(entry)
    if (member) members.push(member)
  }
  const policyRaw = raw.unmentionedPolicy
  const unmentionedPolicy: GroupUnmentionedPolicy =
    policyRaw === 'last_speaker' || policyRaw === 'all' ? policyRaw : 'none'
  const unmentionedMemberId = nonBlankString(raw.unmentionedMemberId, 128)
  const leaderMemberId = nonBlankString(raw.leaderMemberId, 128)
  const lastSpeakerMemberId = nonBlankString(raw.lastSpeakerMemberId, 128)
  const defaultCwd = typeof raw.defaultCwd === 'string' ? raw.defaultCwd : ''
  const maxAgentHops = nonNegInt(raw.maxAgentHops) ?? 10
  const relayHopLimit = nonNegInt(raw.relayHopLimit)
  const memoryMaxBytes = nonNegInt(raw.memoryMaxBytes)
  const remote = parseRemoteHost(raw.remote)
  return {
    roomId,
    title,
    defaultCwd,
    unmentionedPolicy,
    ...(unmentionedMemberId ? { unmentionedMemberId } : {}),
    ...(leaderMemberId ? { leaderMemberId } : {}),
    ...(typeof raw.leaderSyncedDefaultMember === 'boolean'
      ? { leaderSyncedDefaultMember: raw.leaderSyncedDefaultMember }
      : {}),
    allowAgentMentions: raw.allowAgentMentions !== false,
    maxAgentHops,
    ...(relayHopLimit !== undefined ? { relayHopLimit } : {}),
    lastSeq: nonNegInt(raw.lastSeq) ?? 0,
    ...(lastSpeakerMemberId ? { lastSpeakerMemberId } : {}),
    rosterVersion: nonNegInt(raw.rosterVersion) ?? 0,
    memoryVersion: nonNegInt(raw.memoryVersion) ?? 0,
    ...(memoryMaxBytes !== undefined ? { memoryMaxBytes } : {}),
    humanEpoch: nonNegInt(raw.humanEpoch) ?? 0,
    relayPaused: raw.relayPaused === true,
    pinned: raw.pinned === true,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    members,
    ...(remote ? { remote } : {}),
  }
}

export function parseGroupRoomsList(value: unknown): GroupRoom[] | null {
  const raw = recordOf(value)
  if (!raw || !Array.isArray(raw.rooms)) return null
  const rooms: GroupRoom[] = []
  const seen = new Set<string>()
  for (const entry of raw.rooms.slice(0, 256)) {
    const room = parseGroupRoom(entry)
    if (room && !seen.has(room.roomId)) {
      seen.add(room.roomId)
      rooms.push(room)
    }
  }
  return rooms
}

export function parseGroupMessage(value: unknown): GroupMessage | null {
  const raw = recordOf(value)
  if (!raw) return null
  const roomId = nonBlankString(raw.roomId, 560)
  const seq = nonNegInt(raw.seq)
  const messageId = nonBlankString(raw.messageId, 256)
  const senderType = raw.senderType
  if (
    !roomId ||
    seq === undefined ||
    seq < 1 ||
    !messageId ||
    (senderType !== 'user' && senderType !== 'agent' && senderType !== 'system') ||
    typeof raw.content !== 'string'
  ) {
    return null
  }
  const mentionedMemberIds = Array.isArray(raw.mentionedMemberIds)
    ? raw.mentionedMemberIds.filter((id): id is string => typeof id === 'string').slice(0, 64)
    : []
  const attachments: GroupAttachment[] = []
  if (Array.isArray(raw.attachments)) {
    for (const item of raw.attachments.slice(0, 12)) {
      const obj = recordOf(item)
      const kind = obj?.kind
      const attachmentId = nonBlankString(obj?.attachmentId, 256)
      const name = nonBlankString(obj?.name, 256)
      const path = nonBlankString(obj?.path, 4096)
      const bytes = nonNegInt(obj?.bytes)
      if ((kind === 'image' || kind === 'file') && attachmentId && name && path && bytes !== undefined) {
        const mediaType = nonBlankString(obj?.mediaType, 128)
        attachments.push({
          kind,
          attachmentId,
          name,
          path,
          bytes,
          ...(mediaType ? { mediaType } : {}),
        })
      }
    }
  }
  const senderMemberId = nonBlankString(raw.senderMemberId, 128)
  const senderHandle = nonBlankString(raw.senderHandle, 128)
  const senderName = typeof raw.senderName === 'string' && raw.senderName.trim() ? raw.senderName : undefined
  const senderThreadId = nonBlankString(raw.senderThreadId, 256)
  const replyToSeq = nonNegInt(raw.replyToSeq)
  const durationMs = nonNegInt(raw.durationMs)
  return {
    roomId,
    seq,
    messageId,
    senderType,
    ...(senderMemberId ? { senderMemberId } : {}),
    ...(senderHandle ? { senderHandle } : {}),
    ...(senderName ? { senderName } : {}),
    ...(senderThreadId ? { senderThreadId } : {}),
    ...(replyToSeq !== undefined && replyToSeq >= 1 ? { replyToSeq } : {}),
    content: raw.content.slice(0, 16_000),
    ...(attachments.length > 0 ? { attachments } : {}),
    mentionedMemberIds,
    ...(raw.mentionAll === true ? { mentionAll: true } : {}),
    hopCount: nonNegInt(raw.hopCount) ?? 0,
    ...(durationMs !== undefined ? { durationMs } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  }
}

export function parseGroupRoomDetail(value: unknown): GroupRoomDetail | null {
  const raw = recordOf(value)
  if (!raw || !Array.isArray(raw.messages)) return null
  const room = raw.room === null ? null : parseGroupRoom(raw.room)
  if (raw.room !== null && room === null) return null
  const messages: GroupMessage[] = []
  for (const entry of raw.messages.slice(0, 500)) {
    const parsed = parseGroupMessage(entry)
    if (parsed) messages.push(parsed)
  }
  return {
    room,
    messages,
    hasMore: raw.hasMore === true,
  }
}

export function parseGroupMemory(value: unknown): GroupMemorySnapshot | null {
  const raw = recordOf(value)
  if (!raw) return null
  const roomId = nonBlankString(raw.roomId, 560)
  const memoryVersion = nonNegInt(raw.memoryVersion)
  if (!roomId || memoryVersion === undefined || typeof raw.content !== 'string') return null
  return {
    roomId,
    memoryVersion,
    content: raw.content,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
  }
}

export function activeGroupMembers(room: GroupRoom): GroupMember[] {
  const visible = room.members.filter((member) => member.status !== 'removed')
  const leaderId = room.leaderMemberId
  return [...visible].sort((a, b) => {
    const aLeader = a.memberId === leaderId ? 0 : 1
    const bLeader = b.memberId === leaderId ? 0 : 1
    if (aLeader !== bLeader) return aLeader - bLeader
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return a.displayName.localeCompare(b.displayName)
  })
}

export function effectiveGroupHopLimit(room: GroupRoom): number {
  return room.relayHopLimit !== undefined ? room.relayHopLimit : room.maxAgentHops
}

export function isLocalInspectableMember(room: GroupRoom, member: GroupMember): boolean {
  return !room.remote && isThreadId(member.threadId)
}

export function summarizeGroupDelivery(room: GroupRoom, member: GroupMember): GroupDeliverySummary {
  const deliveredSeq = Math.min(member.lastDeliveredSeq, room.lastSeq)
  const unreadCount = Math.max(0, room.lastSeq - member.lastDeliveredSeq)
  return {
    deliveredSeq,
    unreadCount,
    rosterSynced: member.lastRosterVersion >= room.rosterVersion,
    memorySynced: room.memoryVersion === 0 || member.lastMemoryVersion >= room.memoryVersion,
  }
}

export function findRoomsForThread(
  rooms: readonly GroupRoom[],
  threadId: string | undefined,
): ThreadGroupMembership[] {
  if (!threadId) return []
  const memberships: ThreadGroupMembership[] = []
  for (const room of rooms) {
    const self = room.members.find(
      (member) => member.threadId === threadId && member.status !== 'removed',
    )
    if (!self) continue
    const teammates = activeGroupMembers(room).filter((member) => member.memberId !== self.memberId)
    memberships.push({
      room,
      member: self,
      isLeader: room.leaderMemberId === self.memberId,
      teammates,
    })
  }
  return memberships
}

export function aggregateGroupUsage(
  room: GroupRoom,
  usageByThread: ReadonlyMap<string, Usage | null>,
): GroupUsageAggregate {
  const members = activeGroupMembers(room)
  let localInspectableMembers = 0
  let reportedMembers = 0
  let peakPercent: number | null = null
  let peakMember: GroupMember | undefined
  let peakUsedTokens: number | undefined
  let peakWindowTokens: number | undefined
  let inputSum = 0
  let inputCount = 0
  let outputSum = 0
  let outputCount = 0
  let totalSum = 0
  let totalCount = 0
  let costSum = 0
  let costCount = 0
  let hasUnpriced = false

  for (const member of members) {
    if (!isLocalInspectableMember(room, member)) continue
    localInspectableMembers += 1
    const usage = usageByThread.get(member.threadId)
    if (!usage) continue
    reportedMembers += 1
    const occ = occupancyOf(usage)
    if (occ && (peakPercent === null || occ.percent > peakPercent)) {
      peakPercent = occ.percent
      peakMember = member
      peakUsedTokens = occ.used
      peakWindowTokens = occ.capacity
    }
    const input = finiteNumber(usage.inputTokens)
    const output = finiteNumber(usage.outputTokens)
    const total =
      finiteNumber(usage.totalTokens) ??
      (input !== undefined && output !== undefined ? input + output : undefined)
    if (input !== undefined) {
      inputSum += input
      inputCount += 1
    }
    if (output !== undefined) {
      outputSum += output
      outputCount += 1
    }
    if (total !== undefined) {
      totalSum += total
      totalCount += 1
    }
    const cost = finiteNumber(usage.totalCostUsd)
    if (cost !== undefined) {
      costSum += cost
      costCount += 1
    }
    if (usage.unpricedModels && usage.unpricedModels.length > 0) {
      hasUnpriced = true
    }
  }

  return {
    activeMembers: members.length,
    localInspectableMembers,
    reportedMembers,
    peakPercent,
    ...(peakMember ? { peakMember } : {}),
    ...(peakUsedTokens !== undefined ? { peakUsedTokens } : {}),
    ...(peakWindowTokens !== undefined ? { peakWindowTokens } : {}),
    totalInputTokens: inputCount > 0 ? inputSum : null,
    totalOutputTokens: outputCount > 0 ? outputSum : null,
    totalTokens: totalCount > 0 ? totalSum : null,
    totalCostUsd: costCount > 0 ? costSum : null,
    hasUnpriced,
  }
}

export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(text).length
  }
  return text.length
}

function unescapeXmlAttr(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

export function parseGroupDeliveryEnvelope(text: string): GroupDeliveryEnvelope | null {
  const start = text.indexOf('<codexhost_group')
  if (start < 0 || start > 256) return null
  const openEnd = text.indexOf('>', start)
  if (openEnd < 0) return null
  const openTag = text.slice(start, openEnd + 1)
  const attr = (name: string): string | undefined => {
    const match = new RegExp(`\\b${name}="([^"]*)"`, 'u').exec(openTag)
    return match?.[1] ? unescapeXmlAttr(match[1]) : undefined
  }
  const roomId = attr('room')
  const roomTitle = attr('title')
  const you = attr('you')
  const hasRoster = text.includes('<roster')
  const hasActivity = text.includes('<activity>')
  const memoryMatch = /<memory\b[^>]*\bversion="(\d+)"/u.exec(text)
  const memoryVersion = memoryMatch ? Number(memoryMatch[1]) : undefined
  const messageMatches = text.match(/<message\b/gu)
  const messageCount = messageMatches ? messageMatches.length : 0
  const hasOmittedMessages = text.includes('Earlier messages (seq ') || text.includes('truncated; run')
  return {
    ...(roomId ? { roomId } : {}),
    ...(roomTitle ? { roomTitle } : {}),
    ...(you ? { you } : {}),
    hasRoster,
    hasActivity,
    ...(memoryVersion !== undefined && Number.isFinite(memoryVersion) ? { memoryVersion } : {}),
    messageCount,
    hasOmittedMessages,
  }
}
