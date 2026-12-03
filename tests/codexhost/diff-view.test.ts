import assert from 'node:assert/strict'
import test from 'node:test'
import type { HistoryItem } from '../../src/codexhost/api.ts'
import { extractRecordDiff } from '../../src/codexhost/diff-view.ts'

function toolCall(argumentsText: string, toolName = 'edit'): HistoryItem {
  return {
    id: 'record-1',
    kind: 'tool',
    title: toolName,
    toolName,
    text: argumentsText,
    arguments: argumentsText,
    seq: 1,
    eventType: 'tool/call',
  }
}

test('extractRecordDiff parses apply_patch blocks with file headers and counts', () => {
  const patch = [
    '*** Begin Patch',
    '*** Update File: src/app.ts',
    '@@ -1,2 +1,3 @@',
    ' const a = 1',
    '-const b = 2',
    '+const b = 3',
    '+const c = 4',
    '*** End Patch',
  ].join('\n')
  const parsed = extractRecordDiff(toolCall(JSON.stringify({ patch }), 'apply_patch'))
  assert.ok(parsed)
  assert.equal(parsed.kind, 'patch')
  assert.equal(parsed.totalAdditions, 2)
  assert.equal(parsed.totalDeletions, 1)
  assert.equal(parsed.sections.length, 1)
  assert.equal(parsed.sections[0]!.header, 'Update File: src/app.ts')
})

test('extractRecordDiff parses replacement arguments and multi-edit arrays', () => {
  const single = extractRecordDiff(
    toolCall(
      JSON.stringify({
        file_path: 'src/index.ts',
        old_string: 'line1\noldLine\nline3',
        new_string: 'line1\nnewLine\nline3',
      }),
    ),
  )
  assert.ok(single)
  assert.equal(single.kind, 'replace')
  assert.equal(single.totalAdditions, 1)
  assert.equal(single.totalDeletions, 1)
  assert.equal(single.sections[0]!.header, 'src/index.ts')

  const multi = extractRecordDiff(
    toolCall(
      JSON.stringify({
        Path: 'src/multi.ts',
        Edits: [
          { Target: 'alpha', Replacement: 'beta' },
          { Target: 'gamma', Replacement: 'delta\nepsilon' },
        ],
      }),
      'edit_file',
    ),
  )
  assert.ok(multi)
  assert.equal(multi.sections.length, 2)
  assert.equal(multi.totalAdditions, 3)
  assert.equal(multi.totalDeletions, 2)
})

test('extractRecordDiff rejects plain text and non-diff JSON arguments', () => {
  assert.equal(extractRecordDiff(toolCall(JSON.stringify({ path: 'README.md' }), 'read')), null)
  assert.equal(extractRecordDiff(toolCall('just regular output text', 'bash')), null)
  assert.equal(
    extractRecordDiff(toolCall(JSON.stringify({ old_string: 'same', new_string: 'same' }))),
    null,
  )
})
