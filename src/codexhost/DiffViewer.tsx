import { memo, type ReactElement } from 'react'
import type { ParsedDiff } from './diff-view.ts'
import type { Translate } from './i18n.ts'

export const DiffViewer = memo(function DiffViewer({
  diff,
  t,
}: {
  diff: ParsedDiff
  t: Translate
}): ReactElement {
  return (
    <div className="ch-diff-view" role="region" aria-label={t('diffView')}>
      <div className="ch-diff-summary">
        <span className="ch-diff-stat is-add">+{diff.totalAdditions}</span>
        <span className="ch-diff-stat is-del">-{diff.totalDeletions}</span>
        <span className="ch-diff-sections">
          {diff.sections.length} {t('diffSections')}
        </span>
      </div>
      {diff.sections.map((section, secIndex) => (
        <div key={secIndex} className="ch-diff-section">
          {section.header && (
            <div className="ch-diff-head">
              <span className="ch-diff-file" title={section.header}>
                {section.header}
              </span>
              <span className="ch-diff-counts">
                <em className="is-add">+{section.additions}</em>
                <em className="is-del">-{section.deletions}</em>
              </span>
            </div>
          )}
          <pre className="ch-diff-code">
            <code>
              {section.lines.map((line, lineIndex) => (
                <span key={lineIndex} className={`ch-diff-line is-${line.kind}`}>
                  <span className="ch-diff-prefix" aria-hidden="true">
                    {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : line.kind === 'ctx' ? ' ' : ''}
                  </span>
                  <span className="ch-diff-text">{line.text}</span>
                </span>
              ))}
            </code>
          </pre>
        </div>
      ))}
    </div>
  )
})
