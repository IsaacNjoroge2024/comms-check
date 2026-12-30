const SECONDS = [5, 4, 3, 2, 1];

/** Calls `onSecond` for each of the last five seconds. The server's times shift a little, so no second counts twice. */
export function createCountdown() {
  let lowest = Number.POSITIVE_INFINITY;
  return (msLeft: number, onSecond: () => void) => {
    if (msLeft > 5_000) lowest = Number.POSITIVE_INFINITY;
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
  };
}
