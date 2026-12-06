import type { SessionRow } from './api.ts'
import { isThreadId } from './model.ts'

export type ThreadTreeStatus = 'running' | 'waiting' | 'idle' | 'unknown'

export interface ThreadTreeNode {
  readonly harnessId: string
  readonly title?: string
  readonly status: ThreadTreeStatus
  readonly archived: boolean
  readonly updatedAtMs?: number
}

export interface ThreadTreeSnapshot {
  readonly revision: number
  readonly parents: Readonly<Record<string, string>>
  readonly delegations?: Readonly<Record<string, { readonly createdAtMs: number }>>
  readonly handoffs?: Readonly<
    Record<string, { readonly sourceThreadId: string; readonly createdAtMs: number }>
  >
  readonly nodes: Readonly<Record<string, ThreadTreeNode>>
  readonly truncated: boolean
}

export type RelationshipKind = 'subagent' | 'delegation' | 'handoff' | 'fork' | 'tree' | 'parent'

export interface RelatedSession {
  id: string
  title: string
  role: 'parent' | 'child'
  kind: RelationshipKind
  harness?: string
  harnessName?: string
  loaded: boolean
  status?: ThreadTreeStatus
  archived?: boolean
  createdAtMs?: number
  fromTree?: boolean
}

const PRIORITY: Record<RelationshipKind, number> = {
  subagent: 6,
  delegation: 5,
  handoff: 4,
  fork: 3,
  tree: 2,
  parent: 1,
}

function parentsOf(row: SessionRow): { id: string; kind: RelationshipKind; createdAtMs?: number }[] {
  const candidates: { id?: string; kind: RelationshipKind; createdAtMs?: number }[] = [
    { id: row.parentId, kind: row.origin === 'subagent' ? 'subagent' : 'parent' },
    { id: row.forkParentId, kind: 'fork' },
    { id: row.treeParentId, kind: 'tree' },
    ...(row.handoff
      ? [
          {
            id: row.handoff.sourceThreadId,
            kind: 'handoff' as const,
            createdAtMs: row.handoff.createdAtMs,
          },
        ]
      : []),
  ]
  return candidates.filter(
    (edge): edge is { id: string; kind: RelationshipKind; createdAtMs?: number } =>
      isThreadId(edge.id) && edge.id !== row.id,
  )
}

export function relatedSessions(
  rows: readonly SessionRow[],
  selected: string,
  tree?: ThreadTreeSnapshot | null,
): RelatedSession[] {
  if (!isThreadId(selected)) return []
  const rowById = new Map<string, SessionRow>()
  for (const row of rows) rowById.set(row.id, row)
  const result = new Map<string, RelatedSession>()
  const add = (
    id: string,
    role: RelatedSession['role'],
    kind: RelationshipKind,
    extra?: { createdAtMs?: number; fromTree?: boolean },
  ): void => {
    if (!isThreadId(id) || id === selected) return
    const key = `${role}:${id}`
    const previous = result.get(key)
    const node = tree?.nodes && typeof tree.nodes === 'object' ? tree.nodes[id] : undefined
    const row = rowById.get(id)
    const nextCreatedAt = extra?.createdAtMs ?? previous?.createdAtMs
    const nextFromTree = extra?.fromTree || previous?.fromTree
    if (previous && PRIORITY[previous.kind] >= PRIORITY[kind]) {
      if (
        (nextCreatedAt !== undefined && previous.createdAtMs === undefined) ||
        (node && previous.status === undefined)
      ) {
        result.set(key, {
          ...previous,
          ...(nextCreatedAt === undefined ? {} : { createdAtMs: nextCreatedAt }),
          ...(node ? { status: node.status, archived: node.archived } : {}),
          ...(nextFromTree ? { fromTree: true } : {}),
        })
      }
      return
    }
    const harness = row?.harness ?? node?.harnessId
    const harnessName = row?.harnessName
    result.set(key, {
      id,
      title: row?.title || node?.title || '',
      role,
      kind,
      loaded: row !== undefined,
      ...(harness ? { harness } : {}),
      ...(harnessName ? { harnessName } : {}),
      ...(node ? { status: node.status, archived: node.archived } : {}),
      ...(nextCreatedAt === undefined ? {} : { createdAtMs: nextCreatedAt }),
      ...(nextFromTree ? { fromTree: true } : {}),
    })
  }
  const current = rowById.get(selected)
  if (current) {
    for (const edge of parentsOf(current)) {
      add(
        edge.id,
        'parent',
        edge.kind,
        edge.createdAtMs === undefined ? undefined : { createdAtMs: edge.createdAtMs },
      )
    }
  }
  for (const row of rows) {
    if (!isThreadId(row.id) || row.id === selected) continue
    for (const edge of parentsOf(row)) {
      if (edge.id === selected) {
        add(
          row.id,
          'child',
          edge.kind,
          edge.createdAtMs === undefined ? undefined : { createdAtMs: edge.createdAtMs },
        )
      }
    }
  }
  if (tree && tree.parents && typeof tree.parents === 'object') {
    const parentId = tree.parents[selected]
    if (parentId) {
      const delegation = tree.delegations?.[selected]
      add(parentId, 'parent', delegation ? 'delegation' : 'tree', {
        ...(delegation ? { createdAtMs: delegation.createdAtMs } : {}),
        fromTree: true,
      })
    }
    const incomingHandoff = tree.handoffs?.[selected]
    if (incomingHandoff) {
      add(incomingHandoff.sourceThreadId, 'parent', 'handoff', {
        createdAtMs: incomingHandoff.createdAtMs,
        fromTree: true,
      })
    }
    for (const [childId, targetParentId] of Object.entries(tree.parents)) {
      if (targetParentId !== selected) continue
      const delegation = tree.delegations?.[childId]
      add(childId, 'child', delegation ? 'delegation' : 'tree', {
        ...(delegation ? { createdAtMs: delegation.createdAtMs } : {}),
        fromTree: true,
      })
    }
    if (tree.handoffs && typeof tree.handoffs === 'object') {
      for (const [targetId, handoff] of Object.entries(tree.handoffs)) {
        if (handoff?.sourceThreadId !== selected) continue
        add(targetId, 'child', 'handoff', {
          createdAtMs: handoff.createdAtMs,
          fromTree: true,
        })
      }
    }
  }
  return [...result.values()]
}
