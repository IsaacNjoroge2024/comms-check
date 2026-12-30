import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { MapScene } from './mapScene.ts';
import type { MapView } from './mapView.ts';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const onMotionChange = (listener: () => void) => {
  reduced.addEventListener('change', listener);
  return () => reduced.removeEventListener('change', listener);
};

/** PixiJS loads only here. Until it is ready, and whenever it cannot run, the SVG map stays. */
export function useMapScene(view: MapView) {
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<MapScene | null>(null);
  const latest = useRef(view);
  const still = useSyncExternalStore(onMotionChange, () => reduced.matches);

  useEffect(() => {
    const box = host.current;
    if (!box || still) return;
    let stopped = false;
    let made: MapScene | undefined;
    const drop = () => {
      setScene(null);
      made?.destroy();
      made = undefined;
    };
    const load = async () => {
      const { createMapScene } = await import('./mapScene.ts');
      if (stopped) return;
      const next = await createMapScene(box, latest.current, drop);
      if (stopped) return next.destroy();
      made = next;
      // The two maps must change in the same frame.
      flushSync(() => setScene(next));
    };
    load().catch((error) => console.warn('The animated map is off:', error));
    return () => {
      stopped = true;
      drop();
    };
  }, [still]);

  useEffect(() => {
    latest.current = view;
    scene?.show(view);
  });

  return { host, live: scene !== null && !still };
}
