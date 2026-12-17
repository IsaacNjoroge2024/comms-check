/** A clock and a scheduler that only move when a test says so. */
export function createFakeTime(start = 1_000) {
  let clock = start;
  let nextId = 0;
  const timers = new Map<number, { at: number; run: () => void }>();

  return {
    now: () => clock,
    scheduler: (run: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: clock + ms, run });
      return () => void timers.delete(id);
    },
    /** Moves the clock on, running every timer that falls due on the way, earliest first. */
    advance(ms: number) {
      const target = clock + ms;
      for (let runs = 0; ; runs++) {
        if (runs > 10_000) throw new Error('timers keep firing without time passing');
        const due = [...timers]
          .filter(([, timer]) => timer.at <= target)
          .sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
        if (!due) break;
        timers.delete(due[0]);
        clock = Math.max(clock, due[1].at);
        due[1].run();
      }
      clock = target;
    },
    get pending() {
      return timers.size;
    },
  };
}

export type FakeTime = ReturnType<typeof createFakeTime>;
