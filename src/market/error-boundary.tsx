import { Component, type ErrorInfo, type ReactNode } from 'react'
import { translator } from '../codexhost/i18n.ts'

export class MarketErrorBoundary extends Component<
  { children: ReactNode; locale: string },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {}

  render(): ReactNode {
    if (this.state.failed) {
      const t = translator(this.props.locale)
      return (
        <div className="ch-context">
          <div className="ch-shell">
            <p role="alert" className="ch-error">
              {t('errorBoundary')}
            </p>
            <button
              type="button"
              className="ch-button"
              onClick={() => this.setState({ failed: false })}
            >
              {t('retry')}
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
