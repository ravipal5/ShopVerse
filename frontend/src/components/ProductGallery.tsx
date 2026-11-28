import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import Icon from "./Icon";

const control = "grid size-11 place-items-center rounded-full border border-slate-200 bg-white text-slate-800 shadow-sm hover:bg-slate-100 disabled:opacity-35";

export default function ProductGallery({ name, images, children }: { name: string; images: string[]; children: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [hovering, setHovering] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const image = images[index];

  function select(next: number) {
    setIndex(next);
    setZoom(1);
  }

  function followPointer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || zoom !== 1) return;
    const viewport = event.currentTarget;
    const bounds = viewport.getBoundingClientRect();
    viewport.style.setProperty("--photo-x", `${event.clientX - bounds.left - viewport.clientLeft}px`);
    viewport.style.setProperty("--photo-y", `${event.clientY - bounds.top - viewport.clientTop}px`);
    if (!hovering) setHovering(true);
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:gap-8">
        <section aria-label="Product image preview" className="min-w-0">
          {image ? (
            <div ref={preview} className="relative">
              <div onPointerMove={followPointer} onPointerLeave={() => setHovering(false)}
                className={`aspect-square rounded-2xl border border-[#deded5] bg-[#f2f2ed] ${zoom === 1 ? "cursor-zoom-in overflow-hidden" : "overflow-auto"}`}>
                <img key={image} src={image} alt={`${name}, image ${index + 1} of ${images.length}`}
                  className={`block aspect-square max-w-none object-contain p-4 motion-safe:transition-transform sm:p-7 ${hovering && zoom === 1 ? "scale-150" : ""}`}
                  style={{ width: `${zoom * 100}%`, transformOrigin: "var(--photo-x, 50%) var(--photo-y, 50%)" }} />
              </div>
              {images.length > 1 && (
                <>
                  <button type="button" aria-label="Previous image" className={`absolute left-2 top-1/2 -translate-y-1/2 ${control}`}
                    onClick={() => select((index + images.length - 1) % images.length)}><Icon name="previous" /></button>
                  <button type="button" aria-label="Next image" className={`absolute right-2 top-1/2 -translate-y-1/2 ${control}`}
                    onClick={() => select((index + 1) % images.length)}><Icon name="next" /></button>
                </>
              )}
              <div className="absolute bottom-2 right-2 flex gap-1.5">
                <button type="button" aria-label="Zoom out" className={control} disabled={zoom <= 1}
                  onClick={() => setZoom((value) => Math.max(1, value - 0.25))}><Icon name="zoomOut" /></button>
                <button type="button" aria-label="Zoom in" className={control} disabled={zoom >= 2}
                  onClick={() => setZoom((value) => Math.min(2, value + 0.25))}><Icon name="zoomIn" /></button>
              </div>
            </div>
          ) : <div className="grid aspect-square place-items-center rounded-2xl bg-slate-100 text-slate-600">No product images</div>}
        </section>
        {children}
      </div>
      {images.length > 0 && (
        <section aria-labelledby="product-photos" className="mt-10 border-t border-slate-200 pt-6">
          <h2 id="product-photos" className="mb-4 text-xl font-semibold">Product photos</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {images.map((url, position) => (
              <button key={url} type="button" aria-label={`Show image ${position + 1}`} aria-pressed={index === position}
                onClick={() => { select(position); preview.current?.scrollIntoView({ block: "center" }); }}
                className={`overflow-hidden rounded-xl border-2 bg-slate-100 hover:border-blue-600 ${index === position
                  ? "border-blue-800" : "border-slate-200"}`}>
                <img src={url} alt="" loading="lazy" className="aspect-square w-full object-contain p-1.5" />
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
