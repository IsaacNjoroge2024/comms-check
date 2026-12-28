import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './app/App.tsx';
import { surfaceOf } from './app/route.ts';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const small = matchMedia('(max-width: 40rem), (max-height: 30rem) and (pointer: coarse)').matches;
const surface = surfaceOf(location.pathname, small);
document.documentElement.dataset.surface = surface ?? 'phone';

createRoot(root).render(
  <StrictMode>
    <App surface={surface} />
  </StrictMode>,
);
