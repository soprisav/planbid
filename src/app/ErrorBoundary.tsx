import { Component, type ErrorInfo, type ReactNode } from 'react';
import { FEEDBACK_EMAIL, feedbackHref } from './feedback';

/**
 * If the app crashes while drawing, show a way out instead of a blank page.
 * Autosave runs within a second of every change, so the work up to the crash is
 * already in this browser; reloading lists it under Recent projects.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PlanBid crashed', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const details = [
      `${error.name}: ${error.message}`,
      (error.stack ?? '').split('\n').slice(1, 6).join('\n'),
      `Browser: ${navigator.userAgent}`,
    ].join('\n');
    const mail = feedbackHref(
      'PlanBid crashed',
      `What were you doing when it happened?\n\n\n---\n${details}`,
    );
    return (
      <main className="crash-screen" role="alert">
        <img src="/favicon.svg" alt="" width="40" height="40" />
        <h1>Something went wrong</h1>
        <p>
          PlanBid hit an error it couldn’t recover from. Your work up to the last change is saved in
          this browser: reload, then open the project from <strong>Recent projects</strong>.
        </p>
        <div className="crash-actions">
          <button className="primary" onClick={() => window.location.reload()}>
            Reload PlanBid
          </button>
          <a className="button" href={mail}>
            Email us what happened
          </a>
        </div>
        <p className="panel-note">
          The email opens in your own mail app with the error details filled in, so you can see
          exactly what gets sent. Or write to {FEEDBACK_EMAIL}.
        </p>
        <details>
          <summary>Error details</summary>
          <pre>{details}</pre>
        </details>
      </main>
    );
  }
}
