import type { ActivitySummary, CommandActivity, FileActivity } from './activity.ts'
import type { HistoryItem } from './api.ts'
import { previewLine } from './format.ts'
import type { Sample } from './model.ts'

export interface VolumeHotspot {
  id: string
  seq: number
  kind: HistoryItem['kind']
  label: string
  chars: number
  sharePercent: number
  isError: boolean
}

export interface ErrorLoop {
  tool: string
  count: number
  recordIds: string[]
}

export interface WindowDiagnostics {
  totalChars: number
  reasoningChars: number
  topRecords: VolumeHotspot[]
  repeatedFiles: FileActivity[]
  failedCommands: CommandActivity[]
  clippedToolOutputs: HistoryItem[]
  errorLoops: ErrorLoop[]
  compactionEvents: HistoryItem[]
  sampleDelta: { from: number; to: number; delta: number; count: number } | null
}

const COMPACTION_PATTERN = /\b(compact|compaction|compacted|summarize|summary|context[_/-]?trim)\b/i

export function isCompactionEvent(item: HistoryItem): boolean {
  if (item.kind !== 'event') return false
  return COMPACTION_PATTERN.test(item.eventType ?? '') || COMPACTION_PATTERN.test(item.title)
}

function detectErrorLoops(items: readonly HistoryItem[]): ErrorLoop[] {
  const loops: ErrorLoop[] = []
  let activeTool: string | null = null
  let activeIds: string[] = []
  const flush = (): void => {
    if (activeTool !== null && activeIds.length >= 2) {
      loops.push({ tool: activeTool, count: activeIds.length, recordIds: [...activeIds] })
    }
    activeTool = null
    activeIds = []
  }
  for (const item of items) {
    if (item.eventType !== 'tool/result') continue
    if (item.isError === true) {
      const name = item.toolName ?? item.title
      if (activeTool === name) {
        activeIds.push(item.id)
      } else {
        flush()
        activeTool = name
        activeIds = [item.id]
      }
    } else {
      flush()
    }
  }
  flush()
  return loops.sort((a, b) => b.count - a.count).slice(0, 3)
}

export function computeWindowDiagnostics(
  items: readonly HistoryItem[],
  summary: ActivitySummary | null,
  samples: readonly Sample[],
): WindowDiagnostics {
  let totalChars = 0
  let reasoningChars = 0
  const candidates: Array<{ item: HistoryItem; chars: number }> = []
  const clippedToolOutputs: HistoryItem[] = []
  const compactionEvents: HistoryItem[] = []
  for (const item of items) {
    const chars = item.text.length
    totalChars += chars
    if (item.reasoningChars) reasoningChars += item.reasoningChars
    if (chars > 0) candidates.push({ item, chars })
    if (
      item.eventType === 'tool/result' &&
      (item.hostPreview === true || item.textTruncated === true)
    ) {
      clippedToolOutputs.push(item)
    }
    if (isCompactionEvent(item)) compactionEvents.push(item)
  }
  candidates.sort((a, b) => b.chars - a.chars || b.item.seq - a.item.seq)
  const topRecords: VolumeHotspot[] = candidates.slice(0, 3).map(({ item, chars }) => ({
    id: item.id,
    seq: item.seq,
    kind: item.kind,
    label:
      item.toolName ??
      (item.kind === 'user' || item.kind === 'assistant'
        ? previewLine(item.text, 56) || item.title
        : item.title),
    chars,
    sharePercent: totalChars > 0 ? (chars / totalChars) * 100 : 0,
    isError: item.isError === true,
  }))
  const repeatedFiles = (summary?.files ?? [])
    .filter((file) => file.reads >= 3 || file.reads + file.writes + file.searches >= 4)
    .sort(
      (a, b) =>
        b.reads + b.writes + b.searches - (a.reads + a.writes + a.searches) ||
        a.path.localeCompare(b.path),
    )
    .slice(0, 3)
  const failedCommands = (summary?.commands ?? []).filter((command) => command.isError === true)
  const errorLoops = detectErrorLoops(items)
  const firstSample = samples[0]
  const lastSample = samples.at(-1)
  const sampleDelta =
    firstSample && lastSample && samples.length >= 2
      ? {
          from: firstSample.percent,
          to: lastSample.percent,
          delta: lastSample.percent - firstSample.percent,
          count: samples.length,
        }
      : null
  return {
    totalChars,
    reasoningChars,
    topRecords,
    repeatedFiles,
    failedCommands,
    clippedToolOutputs: clippedToolOutputs.slice(0, 5),
    errorLoops,
    compactionEvents,
    sampleDelta,
  }
}
