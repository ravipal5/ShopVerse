import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Product } from "../services/productService";
import Icon from "./Icon";

const rotationDelay = 5_000;
const control = "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-white/45 bg-white/20 text-[#173f34] shadow-sm backdrop-blur-md transition-colors hover:bg-white/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173f34]";

export default function FeaturedProductCarousel({ products }: { products: Product[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const total = products.length;
  const featured = products[index % total];

  useEffect(() => {
    if (total < 2 || !frame.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(frame.current);
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", update);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", update);
    };
  }, [total]);

  useEffect(() => {
    if (total < 2 || !visible || reducedMotion || hovered || focused) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setIndex((current) => (current + 1) % total);
    }, rotationDelay);
    return () => window.clearInterval(timer);
  }, [total, visible, reducedMotion, hovered, focused]);

  return (
    <div ref={frame} role="region" aria-label="Featured recommendations"
      className="relative flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,#cce0bd_0%,#a7c3a1_45%,#6c9d81_100%)] px-14 py-4 sm:py-6"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={(event) => setFocused(event.target.matches(":focus-visible"))}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <Link to={`/products/${featured.id}`} aria-label={`See ${featured.name}`}
        className="group flex w-full max-w-[13rem] flex-col items-center">
        <span className="relative grid aspect-[4/3] w-full place-items-center">
          <img key={featured.id} src={featured.image ?? undefined} alt=""
            onLoad={(event) => { event.currentTarget.dataset.loaded = "true"; }}
            className="peer absolute inset-0 size-full object-contain opacity-0 drop-shadow-[0_14px_20px_#204c3d4d] data-[loaded=true]:opacity-100 motion-safe:transition-transform motion-safe:group-hover:scale-105" />
          <Icon name="bag" className="size-16 text-[#254f3f]/45 peer-data-[loaded=true]:invisible sm:size-20" />
        </span>
        <span className="mt-2 flex max-w-full items-center gap-1 rounded-full bg-[#f9fbf5] px-3 py-1.5 text-center text-xs font-semibold text-[#20473a]">
          {featured.name} <Icon name="next" className="size-3 shrink-0" />
        </span>
      </Link>
      {total > 1 && <div role="group" aria-label="Featured product controls">
        <button type="button" className={`${control} left-2 sm:left-3`} aria-label="Previous featured product"
          onClick={() => setIndex((current) => (current + total - 1) % total)}>
          <Icon name="previous" className="size-5" />
        </button>
        <button type="button" className={`${control} right-2 sm:right-3`} aria-label="Next featured product"
          onClick={() => setIndex((current) => (current + 1) % total)}>
          <Icon name="next" className="size-5" />
        </button>
      </div>}
    </div>
  );
}
