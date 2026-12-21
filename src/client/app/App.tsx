import type { ReactNode } from 'react';
import { StatusPanel } from '../components/index.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { PlayPage } from './PlayPage.tsx';
import type { Surface } from './route.ts';
import { ScreenPage } from './ScreenPage.tsx';
import './app.css';

function page(surface: Surface | null): ReactNode {
  switch (surface) {
    case 'screen':
      return <ScreenPage />;
    case 'phone':
      return <PlayPage />;
    case 'staff':
      return <StatusPanel title="Staff console">Not available yet.</StatusPanel>;
    case null:
      return (
        <StatusPanel variant="warning" title="Page not found">
          Scan the code on the screen to join a game.
        </StatusPanel>
      );
  }
}

const LAYOUT: Record<Surface, string | undefined> = {
  screen: 'cc-stage cc-fill',
  phone: 'cc-phone',
  staff: undefined,
};

export function App({ surface }: { surface: Surface | null }) {
  return (
    <main className={LAYOUT[surface ?? 'phone']}>
      <h1 className="cc-visually-hidden">Comms Check</h1>
      <ErrorBoundary>{page(surface)}</ErrorBoundary>
    </main>
  );
}
