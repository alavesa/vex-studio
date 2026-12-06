import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props { children: ReactNode; fallbackTitle?: string }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Vex Studio crashed:', error, info.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="error-boundary" role="alert">
          <h2>{this.props.fallbackTitle ?? 'Something went wrong'}</h2>
          <pre>{this.state.error.message}</pre>
          <p>Your project is autosaved. Reload the page to continue.</p>
          <button type="button" onClick={() => location.reload()}>Reload</button>
        </div>
      );
    }
    return this.props.children;
  }
}
