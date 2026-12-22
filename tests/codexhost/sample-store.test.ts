import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearOccupancyStore,
  getThreadOccupancy,
  loadPersistedSamples,
  publishThreadUsage,
  savePersistedSamples,
  subscribeThreadOccupancy,
} from '../../src/codexhost/sample-store.ts'

test('publishThreadUsage notifies subscribers and deduplicates identical snapshots', () => {
  clearOccupancyStore()
  let notifications = 0
  const stop = subscribeThreadOccupancy(() => {
    notifications += 1
  })
  try {
    publishThreadUsage('thread-1', {
      contextUsedTokens: 50_000,
      contextWindowTokens: 200_000,
      contextUsagePercent: 25,
      totalCostUsd: 0.12,
    })
    assert.equal(notifications, 1)
    const snap = getThreadOccupancy('thread-1')
    assert.ok(snap)
    assert.equal(snap.percent, 25)
    assert.equal(snap.used, 50_000)
    assert.equal(snap.capacity, 200_000)
    assert.equal(snap.totalCostUsd, 0.12)

    publishThreadUsage('thread-1', {
      contextUsedTokens: 50_000,
      contextWindowTokens: 200_000,
      contextUsagePercent: 25,
      totalCostUsd: 0.12,
    })
    assert.equal(notifications, 1)

    publishThreadUsage('thread-1', {
      contextUsedTokens: 90_000,
      contextWindowTokens: 200_000,
      contextUsagePercent: 45,
    })
    assert.equal(notifications, 2)
    assert.equal(getThreadOccupancy('thread-1')?.percent, 45)

    publishThreadUsage('thread-1', null)
    assert.equal(notifications, 3)
    assert.equal(getThreadOccupancy('thread-1'), undefined)

    publishThreadUsage('thread-1', null)
    assert.equal(notifications, 3)
  } finally {
    stop()
    clearOccupancyStore()
  }
})

test('loadPersistedSamples and savePersistedSamples degrade safely without sessionStorage', () => {
  assert.deepEqual(loadPersistedSamples('thread-1'), [])
  savePersistedSamples('thread-1', [{ time: 1_700_000_000_000, percent: 42 }])
  assert.deepEqual(loadPersistedSamples('thread-1'), [])
})
