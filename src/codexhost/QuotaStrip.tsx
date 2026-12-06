import { memo, type ReactElement } from 'react'
import { formatCurrencyAmount, formatResetCountdown } from './format.ts'
import type { Translate } from './i18n.ts'
import type {
  AccountBalance,
  AccountCredits,
  AccountCreditsPeriod,
  Usage,
} from './model.ts'

interface QuotaRow {
  key: string
  label: string
  remainingPercent: number
  detail?: string
  countdown?: string
}

function periodLabel(period: AccountCreditsPeriod | undefined, t: Translate): string {
  if (period === 'five_hour') return t('planFiveHour')
  if (period === 'seven_day') return t('planSevenDay')
  if (period === 'weekly') return t('planWeekly')
  if (period === 'monthly') return t('planMonthly')
  return t('accountQuota')
}

function quotaTone(remainingPercent: number): 'is-danger' | 'is-warn' | 'is-ok' {
  if (remainingPercent <= 10) return 'is-danger'
  if (remainingPercent <= 30) return 'is-warn'
  return 'is-ok'
}

function formatQuotaDetail(used?: number, limit?: number, unit?: string): string | undefined {
  if (used === undefined || limit === undefined) return undefined
  const fmtNum = (n: number) => n.toFixed(2).replace(/\.?0+$/u, '')
  return `${fmtNum(used)} / ${fmtNum(limit)}${unit ? ` ${unit}` : ''}`
}

export const QuotaStrip = memo(function QuotaStrip({
  usage,
  accountCredits,
  accountBalance,
  locale,
  t,
}: {
  usage: Usage | null
  accountCredits?: AccountCredits
  accountBalance?: AccountBalance
  locale: string
  t: Translate
}): ReactElement | null {
  const rows: QuotaRow[] = []
  if (accountCredits) {
    for (let index = 0; index < accountCredits.windows.length; index++) {
      const win = accountCredits.windows[index]
      const remainingPercent = Math.min(100, Math.max(0, 100 - win.usedPercent))
      const baseLabel =
        win.periodType && win.periodType !== 'unknown'
          ? win.scopeLabel
            ? `${win.scopeLabel} · ${periodLabel(win.periodType, t)}`
            : periodLabel(win.periodType, t)
          : (win.label ?? win.product ?? periodLabel(win.periodType, t))
      const countdown = formatResetCountdown(win.resetsAt, locale) ?? undefined
      const detail = formatQuotaDetail(win.used, win.limit, win.unit)
      rows.push({
        key: `${index}:${baseLabel}`,
        label: baseLabel,
        remainingPercent,
        ...(detail ? { detail } : {}),
        ...(countdown ? { countdown } : {}),
      })
    }
  } else if (usage) {
    if (usage.planFiveHourUsedPercent !== undefined) {
      const countdown = formatResetCountdown(usage.planFiveHourResetsAtUnix, locale) ?? undefined
      rows.push({
        key: 'plan-5h',
        label: t('planFiveHour'),
        remainingPercent: Math.min(100, Math.max(0, 100 - usage.planFiveHourUsedPercent)),
        ...(countdown ? { countdown } : {}),
      })
    }
    if (usage.planSevenDayUsedPercent !== undefined) {
      const countdown = formatResetCountdown(usage.planSevenDayResetsAtUnix, locale) ?? undefined
      rows.push({
        key: 'plan-7d',
        label: t('planSevenDay'),
        remainingPercent: Math.min(100, Math.max(0, 100 - usage.planSevenDayUsedPercent)),
        ...(countdown ? { countdown } : {}),
      })
    }
  }

  if (rows.length === 0 && !accountBalance) return null

  return (
    <div className="ch-quota-strip">
      {rows.length > 0 && (
        <>
          <div className="ch-quota-head">
            <span>{t('accountQuota')}</span>
            {accountCredits?.resetCredits && (
              <span className="ch-quota-reset-badge">
                {t('resetCreditsLabel')} ×{accountCredits.resetCredits.availableCount}
              </span>
            )}
          </div>
          <div className="ch-quota-rows">
            {rows.map((row) => {
              const tone = quotaTone(row.remainingPercent)
              return (
                <div key={row.key} className={`ch-quota-row ${tone}`}>
                  <div className="ch-quota-row-top">
                    <span className="ch-quota-label" title={row.label}>
                      {row.label}
                    </span>
                    <span className="ch-quota-vals">
                      {row.detail && <small>{row.detail}</small>}
                      <b>
                        {row.remainingPercent.toFixed(1).replace(/\.0$/u, '')}% {t('quotaRemaining')}
                      </b>
                    </span>
                  </div>
                  <div className="ch-quota-bar">
                    <i style={{ width: `${row.remainingPercent}%` }} />
                  </div>
                  {row.countdown && <span className="ch-quota-reset">{row.countdown}</span>}
                </div>
              )
            })}
          </div>
        </>
      )}
      {accountBalance && (
        <div className="ch-balance-row">
          <span>
            {t('accountBalance')}
            {accountBalance.label ? ` · ${accountBalance.label}` : ''}
          </span>
          <b>{formatCurrencyAmount(accountBalance.amount, accountBalance.currency)}</b>
        </div>
      )}
    </div>
  )
})
