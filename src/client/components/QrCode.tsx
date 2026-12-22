import { create } from 'qrcode';
import './QrCode.css';

const QUIET = 4;

export interface QrCodeProps {
  text: string;
  label: string;
}

export function QrCode({ text, label }: QrCodeProps) {
  const { size, data } = create(text).modules;
  const path = Array.from(data, (dark, i) => (dark ? `M${i % size} ${Math.floor(i / size)}h1v1h-1z` : '')).join('');
  const box = size + QUIET * 2;
  return (
    <svg className="cc-qr" viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`} role="img" aria-label={label}>
      <path d={path} shapeRendering="crispEdges" />
    </svg>
  );
}
