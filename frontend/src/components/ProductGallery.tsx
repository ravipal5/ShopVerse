import { useState } from "react";
import Icon from "./Icon";

const control = "grid size-11 place-items-center rounded-full border border-slate-200 bg-white text-slate-800 shadow-sm hover:bg-slate-100 disabled:opacity-35";

export default function ProductGallery({ name, images }: { name: string; images: string[] }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const image = images[index];

  function select(next: number) {
    setIndex(next);
    setZoom(1);
  }

  if (!image) {
    return <div className="grid aspect-square place-items-center rounded-2xl bg-slate-100 text-slate-600">No product images</div>;
  }

  return (
    <section aria-label="Product images" className="min-w-0">
      <div className="relative">
        <div className="aspect-square overflow-auto rounded-2xl border border-slate-200 bg-slate-100">
          <img key={image} src={image} alt={`${name}, image ${index + 1} of ${images.length}`}
            className="block aspect-square max-w-none object-contain" style={{ width: `${zoom * 100}%` }} />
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
      {images.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {images.map((url, position) => (
            <button key={url} type="button" aria-label={`Show image ${position + 1}`} aria-pressed={index === position}
              onClick={() => select(position)} className={`overflow-hidden rounded-lg border-2 ${index === position
                ? "border-blue-800" : "border-slate-200"}`}>
              <img src={url} alt="" className="size-14 bg-slate-100 object-contain" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
