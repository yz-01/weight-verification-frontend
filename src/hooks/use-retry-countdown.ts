"use client";

import { useCallback, useEffect, useState } from "react";

import { retryAfterOf } from "@/lib/retry-after";

/**
 * A countdown for a 「尝试次数太多」 refusal (JB357, 客户 12-07 事项 10 第 8 点).
 *
 * `startFrom(error)` starts it from the refusal's `retry_after` (and says
 * whether it was one); `secondsLeft` ticks down once a second to 0, and at 0
 * the form may be sent again - the person never has to guess.
 */
export function useRetryCountdown() {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (until === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      // At zero the wait is over: the form may be sent again.
      if (current >= until) setUntil(null);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  const secondsLeft = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));

  const start = useCallback((seconds: number) => {
    const started = Date.now();
    setNow(started);
    setUntil(started + Math.max(0, seconds) * 1000);
  }, []);

  const startFrom = useCallback(
    (error: unknown) => {
      const seconds = retryAfterOf(error);
      if (seconds > 0) start(seconds);
      return seconds > 0;
    },
    [start],
  );

  const clear = useCallback(() => setUntil(null), []);

  return { secondsLeft, start, startFrom, clear };
}
