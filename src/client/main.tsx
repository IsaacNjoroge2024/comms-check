import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './app/App.tsx';
import { surfaceOf } from './app/route.ts';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const surface = surfaceOf(location.pathname);
document.documentElement.dataset.surface = surface ?? 'phone';

createRoot(root).render(
  <StrictMode>
    <App surface={surface} />
  </StrictMode>,
);
