import type { HistoryItem } from './api.ts'
import { recordOf } from './model.ts'

export type DiffLineKind = 'ctx' | 'add' | 'del' | 'hunk' | 'meta'

export interface DiffLine {
  kind: DiffLineKind
  text: string
}

export interface DiffSection {
  header?: string
  additions: number
  deletions: number
  lines: DiffLine[]
}

export interface ParsedDiff {
  kind: 'patch' | 'replace'
  totalAdditions: number
  totalDeletions: number
  sections: DiffSection[]
}

const MAX_LINES = 600

function countDiffLines(lines: readonly DiffLine[]): { additions: number; deletions: number } {
  let additions = 0
  let deletions = 0
  for (const line of lines) {
    if (line.kind === 'add') additions += 1
    else if (line.kind === 'del') deletions += 1
  }
  return { additions, deletions }
}

function finalizeSections(sections: DiffSection[], kind: ParsedDiff['kind']): ParsedDiff | null {
  const nonEmpty = sections.filter((section) => section.lines.length > 0)
  if (nonEmpty.length === 0) return null
  let totalAdditions = 0
  let totalDeletions = 0
  for (const section of nonEmpty) {
    totalAdditions += section.additions
    totalDeletions += section.deletions
  }
  if (totalAdditions === 0 && totalDeletions === 0) return null
  return { kind, totalAdditions, totalDeletions, sections: nonEmpty }
}

function parsePatchText(raw: string): ParsedDiff | null {
  const lines = raw.split(/\r\n|\r|\n/)
  const hasApplyPatchMarker = lines.some(
    (line) =>
      line.startsWith('*** Update File:') ||
      line.startsWith('*** Add File:') ||
      line.startsWith('*** Delete File:'),
  )
  const hasUnifiedHeader =
    lines.some((line) => line.startsWith('--- ')) &&
    lines.some((line) => line.startsWith('+++ ')) &&
    lines.some((line) => line.startsWith('@@'))
  if (!hasApplyPatchMarker && !hasUnifiedHeader) return null

  const sections: DiffSection[] = []
  let current: DiffSection | null = null
  let emitted = 0

  const ensureSection = (header?: string): DiffSection => {
    if (!current || header !== undefined) {
      current = {
        ...(header === undefined ? {} : { header }),
        additions: 0,
        deletions: 0,
        lines: [],
      }
      sections.push(current)
    }
    return current
  }

  for (const line of lines) {
    if (emitted >= MAX_LINES) break
    if (line === '*** Begin Patch' || line === '*** End Patch') continue
    if (
      line.startsWith('*** Update File:') ||
      line.startsWith('*** Add File:') ||
      line.startsWith('*** Delete File:')
    ) {
      ensureSection(line.slice(4).trim())
      continue
    }
    if (line.startsWith('*** Move to:')) {
      ensureSection().lines.push({ kind: 'meta', text: line.slice(4).trim() })
      emitted += 1
      continue
    }
    if (line.startsWith('diff --git ')) {
      ensureSection(line.slice(11).trim())
      continue
    }
    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      const target = ensureSection()
      if (!target.header && line.startsWith('+++ ')) {
        target.header = line.slice(4).trim()
      }
      target.lines.push({ kind: 'meta', text: line })
      emitted += 1
      continue
    }
    if (line.startsWith('@@')) {
      ensureSection().lines.push({ kind: 'hunk', text: line })
      emitted += 1
      continue
    }
    if (line.startsWith('+')) {
      const sec = ensureSection()
      sec.lines.push({ kind: 'add', text: line.slice(1) })
      sec.additions += 1
      emitted += 1
      continue
    }
    if (line.startsWith('-')) {
      const sec = ensureSection()
      sec.lines.push({ kind: 'del', text: line.slice(1) })
      sec.deletions += 1
      emitted += 1
      continue
    }
    if (line.startsWith(' ') || current !== null) {
      ensureSection().lines.push({ kind: 'ctx', text: line.startsWith(' ') ? line.slice(1) : line })
      emitted += 1
    }
  }
  return finalizeSections(sections, 'patch')
}

function buildReplacementLines(before: string, after: string, remaining: number): DiffLine[] {
  const beforeLines = before ? before.split(/\r\n|\r|\n/) : []
  const afterLines = after ? after.split(/\r\n|\r|\n/) : []
  let prefix = 0
  while (
    prefix < beforeLines.length &&
    prefix < afterLines.length &&
    beforeLines[prefix] === afterLines[prefix]
  ) {
    prefix += 1
  }
  let suffix = 0
  while (
    suffix < beforeLines.length - prefix &&
    suffix < afterLines.length - prefix &&
    beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix += 1
  }
  const lines: DiffLine[] = []
  const push = (kind: DiffLineKind, text: string): void => {
    if (lines.length < remaining) lines.push({ kind, text })
  }
  const leadingContext = Math.max(0, prefix - 2)
  if (leadingContext > 0) push('hunk', `@@ -${leadingContext + 1} +${leadingContext + 1} @@`)
  for (let i = leadingContext; i < prefix; i++) push('ctx', beforeLines[i])
  for (let i = prefix; i < beforeLines.length - suffix; i++) push('del', beforeLines[i])
  for (let i = prefix; i < afterLines.length - suffix; i++) push('add', afterLines[i])
  const trailingCount = Math.min(2, suffix)
  for (let i = 0; i < trailingCount; i++) {
    push('ctx', beforeLines[beforeLines.length - suffix + i])
  }
  return lines
}

function extractPair(obj: Record<string, unknown>): { before: string; after: string } | null {
  const pairs: Array<[string, string]> = [
    ['old_string', 'new_string'],
    ['oldString', 'newString'],
    ['old_str', 'new_str'],
    ['Target', 'Replacement'],
    ['TargetContent', 'ReplacementContent'],
    ['target', 'replacement'],
    ['before', 'after'],
  ]
  for (const [oldKey, newKey] of pairs) {
    const oldVal = obj[oldKey]
    const newVal = obj[newKey]
    if (typeof oldVal === 'string' && typeof newVal === 'string' && oldVal !== newVal) {
      return { before: oldVal, after: newVal }
    }
  }
  return null
}

function pathHeaderOf(obj: Record<string, unknown>): string | undefined {
  for (const key of ['path', 'file_path', 'filePath', 'Path', 'TargetFile']) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

export function extractRecordDiff(item: HistoryItem): ParsedDiff | null {
  const raw = item.arguments ?? item.text
  if (!raw) return null
  const direct = parsePatchText(raw)
  if (direct) return direct

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const obj = recordOf(parsed)
  if (!obj) return null

  for (const key of ['patch', 'input', 'diff', 'patch_text']) {
    if (typeof obj[key] === 'string') {
      const fromField = parsePatchText(obj[key])
      if (fromField) return fromField
    }
  }

  const header = pathHeaderOf(obj)
  const single = extractPair(obj)
  if (single) {
    const lines = buildReplacementLines(single.before, single.after, MAX_LINES)
    const counts = countDiffLines(lines)
    return finalizeSections(
      [
        {
          ...(header === undefined ? {} : { header }),
          ...counts,
          lines,
        },
      ],
      'replace',
    )
  }

  const editList = Array.isArray(obj.Edits)
    ? obj.Edits
    : Array.isArray(obj.edits)
      ? obj.edits
      : Array.isArray(obj.ReplacementChunks)
        ? obj.ReplacementChunks
        : null
  if (!editList) return null

  const sections: DiffSection[] = []
  let budget = MAX_LINES
  for (let idx = 0; idx < editList.length && budget > 0; idx++) {
    const entry = recordOf(editList[idx])
    if (!entry) continue
    const pair = extractPair(entry)
    if (!pair) continue
    const lines = buildReplacementLines(pair.before, pair.after, budget)
    budget -= lines.length
    const counts = countDiffLines(lines)
    const entryHeader = pathHeaderOf(entry) ?? (header ? `${header} (#${idx + 1})` : `#${idx + 1}`)
    sections.push({
      header: entryHeader,
      ...counts,
      lines,
    })
  }
  return finalizeSections(sections, 'replace')
}
