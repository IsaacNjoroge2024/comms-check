const SECONDS = [5, 4, 3, 2, 1];

/** Calls `onSecond` for each of the last five seconds. The server's times shift a little, so no second counts twice. */
export function createCountdown() {
  let lowest = Number.POSITIVE_INFINITY;
  return {
    reset() {
      lowest = Number.POSITIVE_INFINITY;
    },
    follow(msLeft: number, onSecond: () => void) {
      const timers = SECONDS.filter((second) => second < lowest && msLeft > second * 1_000).map((second) =>
        setTimeout(
          () => {
            lowest = second;
            onSecond();
          },
          msLeft - second * 1_000,
        ),
      );
      return () => timers.forEach(clearTimeout);
    },
  };
}
