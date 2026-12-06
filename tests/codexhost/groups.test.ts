import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CodexHostClient } from '../../src/codexhost/api.ts'
import {
  activeGroupMembers,
  aggregateGroupUsage,
  effectiveGroupHopLimit,
  findRoomsForThread,
  isGroupRoomId,
  parseGroupDeliveryEnvelope,
  parseGroupMemory,
  parseGroupRoom,
  parseGroupRoomDetail,
  parseGroupRoomsList,
  summarizeGroupDelivery,
} from '../../src/codexhost/groups.ts'
import { isGroupInvalidation, observeGroupChanges } from '../../src/codexhost/realtime.ts'

const ROOM_LOCAL = '11111111-1111-4111-8111-111111111111'
const ROOM_REMOTE = 'remote:WyJwZWVyLTEiLCJyMSJd'
const THREAD_LEADER = '22222222-2222-4222-8222-222222222222'
const THREAD_WORKER = '33333333-3333-4333-8333-333333333333'
const THREAD_REMOVED = '44444444-4444-4444-8444-444444444444'

function sampleRawRoom(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    roomId: ROOM_LOCAL,
    title: 'Release war room',
    defaultCwd: '/repo/ch-context',
    unmentionedPolicy: 'none',
    unmentionedMemberId: 'm-leader',
    leaderMemberId: 'm-leader',
    leaderSyncedDefaultMember: true,
    allowAgentMentions: true,
    maxAgentHops: 10,
    relayHopLimit: 25,
    lastSeq: 8,
    rosterVersion: 3,
    memoryVersion: 2,
    memoryMaxBytes: 8192,
    humanEpoch: 2,
    relayPaused: false,
    pinned: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
    members: [
      {
        memberId: 'm-worker',
        threadId: THREAD_WORKER,
        handle: 'claude-reviewer',
        displayName: 'Claude Reviewer',
        harnessId: 'claude',
        status: 'active',
        showInSidebar: false,
        joinedAtSeq: 1,
        lastDeliveredSeq: 5,
        lastRosterVersion: 2,
        lastMemoryVersion: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        memberId: 'm-leader',
        threadId: THREAD_LEADER,
        handle: 'codex-lead',
        displayName: 'Codex Lead',
        roleSlug: 'coordinator',
        roleSnapshot: { slug: 'coordinator', name: 'Coordinator' },
        harnessId: 'codex',
        status: 'active',
        showInSidebar: false,
        joinedAtSeq: 0,
        lastDeliveredSeq: 8,
        lastRosterVersion: 3,
        lastMemoryVersion: 2,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        memberId: 'm-gone',
        threadId: THREAD_REMOVED,
        handle: 'old-agent',
        displayName: 'Old Agent',
        harnessId: 'codex',
        status: 'removed',
        joinedAtSeq: 0,
        lastDeliveredSeq: 2,
        lastRosterVersion: 1,
        lastMemoryVersion: 0,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    ...overrides,
  }
}

test('group room ids, room parsing, ordering, delivery cursors and membership lookup', () => {
  assert.equal(isGroupRoomId(ROOM_LOCAL), true)
  assert.equal(isGroupRoomId(ROOM_REMOTE), true)
  assert.equal(isGroupRoomId('not-a-room'), false)

  const room = parseGroupRoom(sampleRawRoom())
  assert.ok(room)
  assert.equal(effectiveGroupHopLimit(room), 25)

  const members = activeGroupMembers(room)
  assert.deepEqual(
    members.map((m) => m.memberId),
    ['m-leader', 'm-worker'],
  )

  const workerDelivery = summarizeGroupDelivery(room, members[1])
  assert.deepEqual(workerDelivery, {
    deliveredSeq: 5,
    unreadCount: 3,
    rosterSynced: false,
    memorySynced: false,
  })

  const leaderDelivery = summarizeGroupDelivery(room, members[0])
  assert.deepEqual(leaderDelivery, {
    deliveredSeq: 8,
    unreadCount: 0,
    rosterSynced: true,
    memorySynced: true,
  })

  const memberships = findRoomsForThread([room], THREAD_LEADER)
  assert.equal(memberships.length, 1)
  assert.equal(memberships[0].isLeader, true)
  assert.deepEqual(
    memberships[0].teammates.map((m) => m.memberId),
    ['m-worker'],
  )
  assert.deepEqual(findRoomsForThread([room], THREAD_REMOVED), [])
})

test('aggregateGroupUsage summarizes reported local members honestly without fabricating zeros', () => {
  const room = parseGroupRoom(sampleRawRoom())!
  const usageMap = new Map([
    [
      THREAD_LEADER,
      {
        contextUsedTokens: 144000,
        contextWindowTokens: 200000,
        contextUsagePercent: 72,
        inputTokens: 180000,
        outputTokens: 22000,
        totalTokens: 202000,
        totalCostUsd: 1.25,
      },
    ],
    [THREAD_WORKER, null],
  ])
  const agg = aggregateGroupUsage(room, usageMap)
  assert.equal(agg.activeMembers, 2)
  assert.equal(agg.localInspectableMembers, 2)
  assert.equal(agg.reportedMembers, 1)
  assert.equal(agg.peakPercent, 72)
  assert.equal(agg.peakMember?.memberId, 'm-leader')
  assert.equal(agg.totalTokens, 202000)
  assert.equal(agg.totalCostUsd, 1.25)

  const remoteRoom = parseGroupRoom(
    sampleRawRoom({
      roomId: ROOM_REMOTE,
      remote: { hostId: 'peer-1', displayName: 'Build Mac', sharedMemory: true },
    }),
  )!
  const remoteAgg = aggregateGroupUsage(remoteRoom, usageMap)
  assert.equal(remoteAgg.localInspectableMembers, 0)
  assert.equal(remoteAgg.reportedMembers, 0)
  assert.equal(remoteAgg.peakPercent, null)
  assert.equal(remoteAgg.totalCostUsd, null)
})

test('parseGroupDeliveryEnvelope detects packed codexhost_group envelopes accurately', () => {
  const packed = `<codexhost_group room="${ROOM_LOCAL}" title="Release &amp; QA" you="Claude Reviewer">
<roster version="3"><member name="Codex Lead" leader="true"/></roster>
<activity>busy: Codex Lead (working)</activity>
<memory version="2">Keep changes read-only.</memory>
<messages>
<![CDATA[Earlier messages (seq 1..3) omitted; run "$CODEXHOST_CLI_PATH" group read ${ROOM_LOCAL} --from 1 --to 3 --format text to inspect.]]>
<message seq="4" sender_type="user" sender="User">Check diff</message>
<message seq="5" sender_type="agent" sender="Codex Lead">@Claude Reviewer please verify</message>
</messages>
</codexhost_group>`
  const parsed = parseGroupDeliveryEnvelope(packed)
  assert.deepEqual(parsed, {
    roomId: ROOM_LOCAL,
    roomTitle: 'Release & QA',
    you: 'Claude Reviewer',
    hasRoster: true,
    hasActivity: true,
    memoryVersion: 2,
    messageCount: 2,
    hasOmittedMessages: true,
  })
  assert.equal(parseGroupDeliveryEnvelope('Regular user message without group envelope'), null)
})

test('group API methods support web groups route, ch/v1/rpc fallback, and graceful legacy null', async () => {
  const seenUrls: string[] = []
  const primaryClient = new CodexHostClient(async (input, init) => {
    const url = String(input)
    seenUrls.push(url)
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (url === 'api/codexhost/groups/list') {
      return new Response(
        JSON.stringify({
          type: 'server-response',
          rpcId: body.rpcId,
          result: { ok: true, value: { rooms: [sampleRawRoom()] } },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (url === 'api/codexhost/groups/get') {
      return new Response(
        JSON.stringify({
          type: 'server-response',
          rpcId: body.rpcId,
          result: {
            ok: true,
            value: {
              room: sampleRawRoom(),
              messages: [
                {
                  roomId: ROOM_LOCAL,
                  seq: 8,
                  messageId: 'msg-8',
                  senderType: 'agent',
                  senderMemberId: 'm-leader',
                  senderName: 'Codex Lead',
                  content: 'Looks ready.',
                  mentionedMemberIds: [],
                  hopCount: 1,
                  durationMs: 2400,
                  createdAt: '2026-12-06T10:00:00.000Z',
                },
              ],
              hasMore: true,
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (url === 'api/codexhost/groups/memory/read') {
      return new Response(
        JSON.stringify({
          type: 'server-response',
          rpcId: body.rpcId,
          result: {
            ok: true,
            value: {
              roomId: ROOM_LOCAL,
              memoryVersion: 2,
              content: '# Shared goals\n- Zero regressions',
              updatedAt: '2026-12-06T09:50:00.000Z',
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return new Response('{}', { status: 404 })
  })

  const rooms = await primaryClient.listGroupRooms(new AbortController().signal)
  assert.equal(rooms?.length, 1)
  const detail = await primaryClient.getGroupRoom(ROOM_LOCAL, new AbortController().signal, {
    limit: 40,
  })
  assert.equal(detail?.messages.length, 1)
  assert.equal(detail?.hasMore, true)
  const memory = await primaryClient.readGroupMemory(ROOM_LOCAL, new AbortController().signal)
  assert.equal(memory?.memoryVersion, 2)
  assert.deepEqual(seenUrls, [
    'api/codexhost/groups/list',
    'api/codexhost/groups/get',
    'api/codexhost/groups/memory/read',
  ])

  const fallbackClient = new CodexHostClient(async (input) => {
    const url = String(input)
    if (url.startsWith('api/codexhost/groups/')) return new Response('Not found', { status: 404 })
    if (url === 'api/ch/v1/rpc') {
      return new Response(JSON.stringify({ result: { rooms: [sampleRawRoom()] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('{}', { status: 404 })
  })
  const fallbackRooms = await fallbackClient.listGroupRooms(new AbortController().signal)
  assert.equal(fallbackRooms?.length, 1)

  const legacyClient = new CodexHostClient(async () => new Response('Not found', { status: 404 }))
  assert.equal(await legacyClient.listGroupRooms(new AbortController().signal), null)
  assert.equal(parseGroupRoomsList({}), null)
  assert.equal(parseGroupRoomDetail({ room: null, messages: 'bad' }), null)
  assert.equal(parseGroupMemory({ roomId: ROOM_LOCAL }), null)
})

test('realtime group event stream enables groupRoomsV1 capability and filters roomId', async () => {
  assert.equal(isGroupInvalidation({ type: 'groups-changed', roomId: ROOM_LOCAL }, ROOM_LOCAL), true)
  assert.equal(isGroupInvalidation({ type: 'groups-changed', roomId: ROOM_REMOTE }, ROOM_LOCAL), false)
  assert.equal(isGroupInvalidation({ type: 'groups-changed' }, ROOM_LOCAL), true)

  let source!: ReadableStreamDefaultController<Uint8Array>
  let requestedUrl = ''
  const events: Array<string | undefined> = []
  const fetcher = (async (url: string | URL | Request) => {
    requestedUrl = String(url)
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        source = controller
      },
    })
    return new Response(body)
  }) as typeof fetch

  const stop = observeGroupChanges(
    ROOM_LOCAL,
    (changedId) => events.push(changedId),
    undefined,
    fetcher,
  )
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  assert.equal(requestedUrl, 'api/ch/v1/events?groupRoomsV1=1')
  const encoder = new TextEncoder()
  source.enqueue(
    encoder.encode(
      `{"type":"groups-changed","roomId":"${ROOM_REMOTE}"}\n` +
        `{"type":"groups-changed","roomId":"${ROOM_LOCAL}"}\n` +
        `{"type":"hello","version":1,"cursor":{"epoch":"ep-1","sequence":2},"reset":true}\n`,
    ),
  )
  await new Promise<void>((resolve) => setTimeout(resolve, 25))
  stop()
  assert.deepEqual(events, [ROOM_LOCAL, undefined])
})
