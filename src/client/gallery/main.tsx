import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/index.css';
import './gallery.css';
import { Gallery } from './Gallery.tsx';

const params = new URLSearchParams(location.search);
const surface = params.get('surface');
if (params.get('frame') === '1' && (surface === 'phone' || surface === 'screen')) {
  document.documentElement.dataset.surface = surface;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
