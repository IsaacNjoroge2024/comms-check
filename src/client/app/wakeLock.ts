interface Page {
  visibilityState: string;
  addEventListener: (type: 'visibilitychange', listener: () => void) => void;
  removeEventListener: (type: 'visibilitychange', listener: () => void) => void;
}

interface Lock {
  release: () => Promise<void>;
}

export function keepAwake(page: Page, wakeLock: { request: (type: 'screen') => Promise<Lock> } | undefined) {
  let lock: Lock | undefined;
  let stopped = false;

  const request = async () => {
    if (!wakeLock || page.visibilityState !== 'visible') return;
    try {
      const next = await wakeLock.request('screen');
      if (stopped) return await next.release();
      void lock?.release();
      lock = next;
    } catch {
      // The browser may refuse, for example on low battery. The game works without it.
    }
  };

  void request();
  page.addEventListener('visibilitychange', request);
  return () => {
    stopped = true;
    page.removeEventListener('visibilitychange', request);
    void lock?.release();
  };
}
