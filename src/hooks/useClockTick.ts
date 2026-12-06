import { useEffect, useState } from "react";

/**
 * Re-renders the caller every `intervalMs`, for UI that depends on the current time
 * (for example, actions that only become valid once a visit has started).
 */
export function useClockTick(intervalMs = 30_000): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return tick;
}
