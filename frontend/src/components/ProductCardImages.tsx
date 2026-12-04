import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Product } from "../services/productService";
import Icon from "./Icon";

export default function ProductCardImages({ product, returnTo, previousReturnTo, onSelect, compact }: {
  product: Product; returnTo: string; previousReturnTo?: string; onSelect?: () => void; compact?: boolean;
}) {
  const photos = [...new Set([product.image, ...(product.galleryImages ?? [])]
    .filter((url): url is string => Boolean(url?.trim())))].slice(0, compact ? 1 : undefined);
  const total = photos.length;
  const frame = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const activeIndex = total > 0 ? index % total : 0;

  useEffect(() => {
    if (total < 2 || !frame.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.25 });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [total]);

  useEffect(() => {
    if (total < 2) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(motion.matches);
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, [total]);

  useEffect(() => {
    if (total < 2 || !visible || paused || hovered || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setIndex((current) => (current + 1) % total);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [total, visible, paused, hovered, reducedMotion]);

  return (
    <div ref={frame} className={`relative overflow-hidden bg-[#f2f2ed] ${compact ? "h-28 sm:h-36" : "aspect-[4/3]"}`}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <Link to={`/products/${product.id}`} state={{ returnTo, previousReturnTo }} onClick={onSelect}
        aria-label={`View ${product.name} details`} className="block h-full">
        {total > 0 ? (
          <img src={photos[activeIndex]} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain p-2" />
        ) : <div className="grid h-full place-items-center text-xs text-slate-600">No photo</div>}
      </Link>
      {total > 1 && (
        <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
          <button type="button" aria-label={`Previous photo of ${product.name}`}
            onClick={() => { setPaused(true); setIndex((activeIndex + total - 1) % total); }}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-white/95 text-slate-950">
            <Icon name="previous" className="size-4" />
          </button>
          {!reducedMotion && (
            <button type="button" aria-label={`${paused ? "Play" : "Pause"} photos of ${product.name}`}
              onClick={() => setPaused((value) => !value)}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-white/95 text-slate-950">
              <Icon name={paused ? "play" : "pause"} className="size-4" />
            </button>
          )}
          <button type="button" aria-label={`Next photo of ${product.name}`}
            onClick={() => { setPaused(true); setIndex((activeIndex + 1) % total); }}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-white/95 text-slate-950">
            <Icon name="next" className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
