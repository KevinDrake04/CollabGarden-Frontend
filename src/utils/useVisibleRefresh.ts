import { useEffect, useEffectEvent } from "react";

const REFRESH_MS = 30_000;

// Poll while a page is open. Hidden tabs wait, and a refresh still running skips the next one.
export function useVisibleRefresh(
  refresh: (signal: AbortSignal) => void | Promise<unknown>,
  enabled: boolean,
) {
  const run = useEffectEvent((signal: AbortSignal) => refresh(signal));

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let running = false;
    let controller: AbortController | null = null;

    async function tick() {
      if (stopped || running || document.visibilityState !== "visible") return;
      running = true;
      controller = new AbortController();
      try {
        await run(controller.signal);
      } catch {
        // Keep the data already on screen.
      } finally {
        running = false;
        controller = null;
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") void tick();
    }

    const interval = window.setInterval(() => void tick(), REFRESH_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      controller?.abort();
    };
  }, [enabled]);
}
