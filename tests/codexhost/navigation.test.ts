import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eventIndexAt, eventX, EVENT_PLOT_WIDTH } from '../../src/codexhost/event-geometry.ts'
import { relatedSessions, type ThreadTreeSnapshot } from '../../src/codexhost/relationships.ts'

const root = '11111111-1111-4111-8111-111111111111'
const child = '22222222-2222-4222-8222-222222222222'
const fork = '33333333-3333-4333-8333-333333333333'
const handoffTarget = '44444444-4444-4444-8444-444444444444'

test('dense timeline coordinates round-trip every record including inset endpoints', () => {
  for (const count of [1, 2, 5, 200]) {
    for (let index = 0; index < count; index++)
      assert.equal(eventIndexAt(eventX(index, count) / EVENT_PLOT_WIDTH, count), index)
  }
  assert.equal(eventIndexAt(-1, 200), 0)
  assert.equal(eventIndexAt(2, 200), 199)
  assert.equal(eventIndexAt(NaN, 200), 0)
  assert.equal(eventIndexAt(0.5, 0), 0)
})

test('reported fork and tree edges remain generic unless subagent origin is explicit', () => {
  const rows = [
    { id: root, title: 'Root' },
    { id: child, title: 'Tree child', treeParentId: root },
    { id: fork, title: 'Fork child', forkParentId: root, treeParentId: root },
  ]
  assert.deepEqual(relatedSessions(rows, root), [
    { id: child, title: 'Tree child', role: 'child', kind: 'tree', loaded: true },
    { id: fork, title: 'Fork child', role: 'child', kind: 'fork', loaded: true },
  ])
  assert.deepEqual(relatedSessions(rows, fork), [
    { id: root, title: 'Root', role: 'parent', kind: 'fork', loaded: true },
  ])
})

test('overlapping relation sources deduplicate and retain the most specific provenance', () => {
  const rows = [
    { id: root, title: 'Root' },
    {
      id: child,
      title: 'Child',
      parentId: root,
      origin: 'subagent' as const,
      treeParentId: root,
      forkParentId: root,
    },
  ]
  assert.deepEqual(relatedSessions(rows, root), [
    { id: child, title: 'Child', role: 'child', kind: 'subagent', loaded: true },
  ])
  assert.deepEqual(relatedSessions(rows, child), [
    { id: root, title: 'Root', role: 'parent', kind: 'subagent', loaded: true },
  ])
  assert.deepEqual(relatedSessions(rows, 'draft:pending'), [])
})

test('thread tree snapshot merges cross-page delegations, handoffs and live node states', () => {
  const tree: ThreadTreeSnapshot = {
    revision: 7,
    parents: { [child]: root },
    delegations: { [child]: { createdAtMs: 1_765_000_000_000 } },
    handoffs: { [handoffTarget]: { sourceThreadId: root, createdAtMs: 1_765_000_100_000 } },
    nodes: {
      [root]: { harnessId: 'codex', title: 'Root Task', status: 'running', archived: false },
      [child]: { harnessId: 'claude-code', title: 'Delegated Check', status: 'waiting', archived: false },
      [handoffTarget]: { harnessId: 'gemini', title: 'Gemini Continuation', status: 'idle', archived: true },
    },
    truncated: false,
  }
  const fromRoot = relatedSessions([], root, tree)
  assert.deepEqual(fromRoot, [
    {
      id: child,
      title: 'Delegated Check',
      role: 'child',
      kind: 'delegation',
      harness: 'claude-code',
      loaded: false,
      status: 'waiting',
      archived: false,
      createdAtMs: 1_765_000_000_000,
      fromTree: true,
    },
    {
      id: handoffTarget,
      title: 'Gemini Continuation',
      role: 'child',
      kind: 'handoff',
      harness: 'gemini',
      loaded: false,
      status: 'idle',
      archived: true,
      createdAtMs: 1_765_000_100_000,
      fromTree: true,
    },
  ])
  const fromHandoff = relatedSessions([], handoffTarget, tree)
  assert.equal(fromHandoff.length, 1)
  assert.equal(fromHandoff[0]?.id, root)
  assert.equal(fromHandoff[0]?.role, 'parent')
  assert.equal(fromHandoff[0]?.kind, 'handoff')
  assert.equal(fromHandoff[0]?.status, 'running')
})
