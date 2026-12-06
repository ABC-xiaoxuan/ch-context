import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatBytes,
  formatCredits,
  formatCurrencyAmount,
  formatResetCountdown,
  formatUsd,
} from '../../src/codexhost/format.ts'

test('small native costs retain a nonzero amount and normal currency precision', () => {
  assert.equal(formatUsd(0), '$0.0000')
  assert.equal(formatUsd(0.000001), '$0.0000010')
  assert.equal(formatUsd(0.184), '$0.1840')
  assert.equal(formatUsd(12.345), '$12.35')
})

test('native fractional credits are never displayed as invented zero', () => {
  assert.equal(formatCredits(0), '0')
  assert.equal(formatCredits(0.125), '0.125')
  assert.equal(formatCredits(1.49), '1.49')
  assert.equal(formatCredits(0.000001), '<0.0001')
  assert.equal(formatCredits(1234.56789), '1,234.5679')
})

test('currency amounts, byte sizes and quota reset countdowns format accurately', () => {
  assert.equal(formatCurrencyAmount(128.5, 'CNY'), '¥128.50')
  assert.equal(formatCurrencyAmount(9.2, 'USD'), '$9.20')
  assert.equal(formatCurrencyAmount(42, 'JPY'), 'JPY 42.00')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(2048), '2 KB')
  assert.equal(formatBytes(1_572_864), '1.5 MB')
  const now = 1_765_000_000_000
  assert.equal(formatResetCountdown(Math.floor(now / 1000) + 7500, 'en', now), 'Resets in 2h 5m')
  assert.equal(formatResetCountdown(Math.floor(now / 1000) + 7500, 'zh-CN', now), '2小时5分后重置')
  assert.equal(formatResetCountdown(Math.floor(now / 1000) - 60, 'zh-CN', now), '即将重置')
  assert.equal(formatResetCountdown('not-a-date', 'en', now), null)
})
