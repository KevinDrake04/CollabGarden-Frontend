import { useEffect, useRef } from "react";

export function parsePositiveId(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function preferredStatus(statuses: readonly string[], priority: readonly string[]) {
  return priority.find((status) => statuses.includes(status)) ?? priority[0] ?? "";
}

// Move a deep link into view once its target is in the document.
// Accordion panels can appear a frame after the page commits.
export function useScrollToId(id: string | null, ready: boolean) {
  const landed = useRef<string | null>(null);

  useEffect(() => {
    if (!id) {
      landed.current = null;
      return;
    }
    if (!ready || landed.current === id) return;
    const target = id;
    const started = performance.now();
    let frame = 0;
    let cancelled = false;

    function look() {
      if (cancelled) return;
      const node = document.getElementById(target);
      if (!node) {
        if (performance.now() - started < 700) frame = requestAnimationFrame(look);
        return;
      }
      if (landed.current === target) return;
      landed.current = target;
      node.scrollIntoView({ block: "center" });
      if (node instanceof HTMLElement) {
        if (!node.hasAttribute("tabindex")) node.tabIndex = -1;
        node.focus({ preventScroll: true });
      }
    }

    look();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [id, ready]);
}
