import { Component, type ReactNode } from 'react';
import { Button, StatusPanel } from '../components/index.ts';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <StatusPanel
        variant="error"
        title="Something broke"
        action={
          <Button size="lg" onClick={() => location.reload()}>
            Reload
          </Button>
        }
      >
        Reload to get back in.
      </StatusPanel>
    );
  }
}
