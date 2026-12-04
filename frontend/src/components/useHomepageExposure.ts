import { useCallback, useEffect, useRef } from "react";
import { recordHomepageActivity, type HomepageAction, type HomepagePlacement } from "../services/homepageMetrics";

export function useHomepageExposure(productId: number, placement?: HomepagePlacement, slot?: number) {
  const card = useRef<HTMLElement>(null);
  const exposure = useRef<{ id: string; sent: Set<HomepageAction> }>(undefined);
  const capture = useCallback((action: HomepageAction) => {
    const current = exposure.current;
    return () => {
      if (!placement || !slot || !current || current.sent.has(action)) return;
      current.sent.add(action);
      current.sent.add("IMPRESSION");
      recordHomepageActivity(current.id, productId, placement, slot, action);
    };
  }, [productId, placement, slot]);
  const record = useCallback((action: HomepageAction) => capture(action)(), [capture]);

  useEffect(() => {
    const element = card.current;
    if (!element || !placement || !slot || !globalThis.crypto?.randomUUID) return;
    exposure.current = { id: crypto.randomUUID(), sent: new Set() };
    let visible = false;
    let timer: number | undefined;
    function check() {
      window.clearTimeout(timer);
      if (visible && document.visibilityState === "visible" && !exposure.current?.sent.has("IMPRESSION")) {
        timer = window.setTimeout(() => record("IMPRESSION"), 500);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      check();
    }, { threshold: 0.5 });
    observer.observe(element);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", check);
      exposure.current = undefined;
    };
  }, [record, placement, slot]);
  return { card, record, capture };
}
