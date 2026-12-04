import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCart } from "../context/CartContext";
import type { Product } from "../services/productService";
import ProductCard from "./ProductCard";
import Icon from "./Icon";

export default function RecommendationRail({ products, title, section, description, action, empty, topPick, onDismiss, relatedTo }: {
  products: Product[]; title: string; section: "recommended" | "home-related"; description?: string;
  action?: ReactNode; empty?: string; topPick?: boolean; onDismiss: (product: Product) => void;
  relatedTo?: Map<number, string>;
}) {
  const { cart, addToCart, updateQuantity } = useCart();
  const track = useRef<HTMLDivElement>(null);
  const [arrows, setArrows] = useState({ previous: false, next: false });
  const trackId = `${section}-rail`;

  useEffect(() => {
    const row = track.current;
    if (!row) return;
    const sync = () => {
      const previous = row.scrollLeft > 2;
      const next = row.scrollLeft + row.clientWidth < row.scrollWidth - 2;
      setArrows((state) => state.previous === previous && state.next === next ? state : { previous, next });
    };
    const observer = new ResizeObserver(sync);
    observer.observe(row);
    row.addEventListener("scroll", sync, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", sync);
    };
  }, [products.length]);

  function move(direction: -1 | 1) {
    const row = track.current;
    if (!row || row.children.length < 2) return;
    const first = row.children[0].getBoundingClientRect();
    const second = row.children[1].getBoundingClientRect();
    row.scrollBy({ left: (second.left - first.left) * direction,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <section aria-labelledby={`${section}-heading`}
      className="mt-6 rounded-2xl border border-[#dce6dc] bg-[#f9fbf8] p-3 sm:mt-8 sm:p-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 sm:mb-4">
        <div>
          <h2 id={`${section}-heading`} className="text-xl font-bold tracking-tight text-[#1b362d] sm:text-2xl">{title}</h2>
          {description && <p className="mt-1 text-sm text-[#52675c]">{description}</p>}
        </div>
        <div className="flex items-center gap-3">
          {action}
          {(arrows.previous || arrows.next) && <div role="group" aria-label={`Browse ${title.toLowerCase()}`} className="flex gap-1.5">
            <button type="button" aria-label={`Previous ${section === "recommended" ? "picks" : "related picks"}`} aria-controls={trackId}
              disabled={!arrows.previous} onClick={() => move(-1)}
              className="grid size-11 place-items-center rounded-full border border-[#d4e0d5] bg-white text-[#255647] hover:bg-[#eaf2eb] disabled:opacity-40">
              <Icon name="previous" />
            </button>
            <button type="button" aria-label={`Next ${section === "recommended" ? "picks" : "related picks"}`} aria-controls={trackId}
              disabled={!arrows.next} onClick={() => move(1)}
              className="grid size-11 place-items-center rounded-full bg-[#17463a] text-white hover:bg-[#12342b] disabled:opacity-40">
              <Icon name="next" />
            </button>
          </div>}
        </div>
      </div>
      {products.length ? <div id={trackId} ref={track} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2
        [&>*]:shrink-0 [&>*]:basis-[calc((100%_-_0.75rem)/2)] [&>*]:snap-start
        sm:[&>*]:basis-[calc((100%_-_1.5rem)/3)] lg:[&>*]:basis-[calc((100%_-_2.25rem)/4)]">
        {products.map((product, index) => <ProductCard key={product.id} section={section} product={product} compact
          relatedTo={relatedTo?.get(product.id)}
          recommendationLabel={index === 0 && topPick ? "Top pick" : undefined}
          onAddToCart={addToCart} onUpdateQuantity={updateQuantity} onDismiss={() => onDismiss(product)}
          quantity={cart.find((item) => item.product.id === product.id)?.quantity ?? 0} />)}
      </div> : <p role="status" className="py-3 text-sm text-[#52675c]">{empty}</p>}
    </section>
  );
}
