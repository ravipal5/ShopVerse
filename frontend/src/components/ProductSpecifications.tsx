import { useEffect, useState } from "react";
import { knownProductResearch, researchProduct, type ProductResearch } from "../services/productResearch";
import type { Product } from "../services/productService";
import { getCatalogMetadata } from "../services/catalogMetadata";

export default function ProductSpecifications({ product }: { product: Product }) {
  const known = knownProductResearch(product);
  const [lookup, setLookup] = useState<ProductResearch>();
  const research = known ?? lookup;
  const metadata = getCatalogMetadata(product);
  const tags = metadata?.tags?.filter((tag) => tag.toLowerCase() !== product.category.toLowerCase());
  const facts = {
    Category: product.category,
    ...(metadata?.brand ? { Brand: metadata.brand } : {}),
    ...(product.color ? { Color: product.color } : {}),
    ...(tags?.length ? { "Product type": tags.join(", ") } : {}),
    ...Object.fromEntries((research?.specs ?? []).map(({ label, value }) => [label, value])),
    ...product.specifications,
  };

  useEffect(() => {
    if (known || Object.keys(product.specifications ?? {}).length > 2) return;
    const controller = new AbortController();
    void researchProduct(product, controller.signal).then((research) => {
      if (!controller.signal.aborted) setLookup(research);
    });
    return () => controller.abort();
  }, [known, product]);

  return (
    <section aria-labelledby="product-specifications" className="mt-8 rounded-2xl border border-[#deded5] bg-white p-5 sm:p-7">
      <h2 id="product-specifications" className="text-xl font-semibold tracking-tight text-[#12342b] sm:text-2xl">
        Product details
      </h2>
      {product.description?.trim() && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 sm:text-base">
        {product.description}
      </p>}
      <dl className="mt-4 grid gap-px overflow-hidden rounded-xl border border-[#e0e8e0] bg-[#e0e8e0] sm:grid-cols-2">
        {Object.entries(facts).map(([label, value]) => (
          <div key={label} className="min-w-0 bg-white px-4 py-3">
            <dt className="text-sm font-semibold text-[#193c31]">{label}</dt>
            <dd className="mt-1 break-words text-sm text-slate-700">{value}</dd>
          </div>
        ))}
      </dl>
      {research?.summary && !research.guide && <p className="mt-4 break-words text-sm leading-relaxed text-slate-700">{research.summary}</p>}
      {research?.guide && <div className="mt-4 rounded-xl bg-[#f5f8f4] p-4 text-sm">
        <h3 className="font-semibold text-[#193c31]">Buying guidance</h3>
        <p className="mt-1 leading-relaxed text-slate-700">{research.summary}</p>
      </div>}
      {research?.note && <p className="mt-3 text-sm text-[#50625a]">{research.note}</p>}
    </section>
  );
}
