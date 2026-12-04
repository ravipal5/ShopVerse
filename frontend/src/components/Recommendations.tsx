import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getRecommendations, type Product, type RecommendationResult } from "../services/productService";
import { comparablePrice, comparisonPlatform, normalizeCatalogQuery, phonePlatform, shortlistRelatedProducts } from "../services/catalogSearch";
import RecommendationRail from "./RecommendationRail";
import Icon from "./Icon";
import ShopVerseLogo from "./ShopVerseLogo";

function readDismissed(key: string): number[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is number => Number.isSafeInteger(id)) : [];
  } catch {
    return [];
  }
}

function mixInterestCategories(products: Product[]) {
  const categories = new Map<string, Product[]>();
  for (const product of products) {
    const category = normalizeCatalogQuery(product.category);
    const group = categories.get(category) ?? [];
    group.push(product);
    categories.set(category, group);
  }
  const mixed: Product[] = [];
  for (let index = 0; mixed.length < products.length; index++) {
    for (const group of categories.values()) {
      if (group[index]) mixed.push(group[index]);
    }
  }
  return mixed;
}

export default function Recommendations({ signedIn, recent, catalog, fallback, onAssistant }: {
  signedIn: boolean; recent: Product[]; catalog: Product[]; fallback: Product[]; onAssistant: () => void;
}) {
  const { user } = useAuth();
  const dismissalKey = `shopverse:discovery-dismissed:${user?.id ?? "guest"}`;
  const [result, setResult] = useState<RecommendationResult>();
  const [failed, setFailed] = useState(false);
  const [dismissed, setDismissed] = useState(() => readDismissed(dismissalKey));
  const [lastDismissal, setLastDismissal] = useState<Product>();

  useEffect(() => {
    const controller = new AbortController();
    getRecommendations(controller.signal)
      .then((recommendations) => {
        if (!controller.signal.aborted) setResult(recommendations);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  function storeDismissed(ids: number[]) {
    setDismissed(ids);
    try {
      localStorage.setItem(dismissalKey, JSON.stringify(ids));
    } catch {
      // Keep the shopper's adjustments available for this visit.
    }
  }

  function dismiss(product: Product) {
    storeDismissed([...new Set([...readDismissed(dismissalKey), ...dismissed, product.id])]);
    setLastDismissal(product);
  }

  const purchased = new Set(result?.purchasedProductIds ?? []);
  const hidden = new Set(dismissed);
  const allowed = (product: Product) => !purchased.has(product.id) && !hidden.has(product.id);
  const saved = recent.filter(allowed);
  const recommendations = result?.products ?? (failed ? fallback : []);
  const candidates = saved.length && !result?.personalized ? saved : [...saved, ...recommendations];
  const unique = [...new Map(candidates.map((product) => [product.id, product])).values()];
  const picks = signedIn && !result && !failed ? []
    : mixInterestCategories(unique.filter((product) => product.availableQuantity > 0 && allowed(product)));
  const featured = picks.find((product) => product.image);
  const available = catalog.filter(allowed);
  const used = new Set(picks.map((product) => product.id));
  const leadPhone = picks.find((product) => phonePlatform(product));
  const singlePlatform = comparisonPlatform(picks);
  const relatedTo = new Map<number, string>();
  const related = picks.flatMap((pick) => {
    const candidates = available.filter((candidate) => !used.has(candidate.id)
      && (!leadPhone || !singlePlatform || !phonePlatform(pick) || comparablePrice(leadPhone, candidate)));
    const [match] = shortlistRelatedProducts(candidates, [pick], 1);
    if (!match) return [];
    used.add(match.id);
    relatedTo.set(match.id, pick.name);
    return [match];
  });
  const competitor = picks.length > 0 && picks.every((product) => phonePlatform(product)) ? comparisonPlatform(picks) : undefined;

  return (
    <>
      <section className="relative isolate grid overflow-hidden rounded-[1.6rem] bg-[#193d33] text-[#f9fbf7] sm:grid-cols-[1.2fr_1fr] lg:rounded-[2rem]">
        <div className="p-5 sm:p-7 lg:px-9 lg:py-8">
          <h1 className="max-w-xl text-[clamp(1.85rem,4vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.045em]">
            Find what fits you
          </h1>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#e1ece1] sm:mt-4 sm:text-base">
            Tell the AI Assistant what matters to you and see products that fit your needs and budget.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3 sm:mt-5">
            <button type="button" onClick={onAssistant}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#dfefbf] px-4 text-sm font-semibold text-[#183b31] hover:bg-[#f0f8dc]">
              <ShopVerseLogo className="size-6" /> Ask AI Assistant
            </button>
            <Link to="/?browse=1" className="inline-flex min-h-11 items-center gap-1 rounded-full border border-white/45 px-4 text-sm font-semibold hover:bg-white/10">
              Browse catalog <Icon name="next" className="size-4" />
            </Link>
          </div>
        </div>
        {featured && <div className="relative hidden items-center justify-center bg-[radial-gradient(ellipse_at_center,#cce0bd_0%,#a7c3a1_45%,#6c9d81_100%)] p-6 sm:flex">
          <Link to={`/products/${featured.id}`} aria-label={`See ${featured.name}`}
            className="group flex w-full max-w-[13rem] flex-col items-center">
            <span className="relative grid aspect-[4/3] w-full place-items-center">
              <img key={featured.id} src={featured.image ?? undefined} alt=""
                onLoad={(event) => { event.currentTarget.dataset.loaded = "true"; }}
                className="peer absolute inset-0 size-full object-contain opacity-0 drop-shadow-[0_14px_20px_#204c3d4d] data-[loaded=true]:opacity-100 motion-safe:transition-transform motion-safe:group-hover:scale-105" />
              <Icon name="bag" className="size-20 text-[#254f3f]/45 peer-data-[loaded=true]:invisible" />
            </span>
            <span className="mt-2 flex max-w-full items-center gap-1 rounded-full bg-[#f9fbf5] px-3 py-1.5 text-center text-xs font-semibold text-[#20473a]">
              {featured.name} <Icon name="next" className="size-3 shrink-0" />
            </span>
          </Link>
        </div>}
      </section>
      {lastDismissal && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce6dc] bg-white px-3 text-sm text-[#3f5850]">
        <p role="status">{lastDismissal.name} removed from your picks.</p>
        <button type="button" onClick={() => {
          storeDismissed([...new Set([...readDismissed(dismissalKey), ...dismissed])].filter((id) => id !== lastDismissal.id));
          setLastDismissal(undefined);
        }} className="min-h-11 px-2 font-semibold text-[#255647] hover:underline">Undo</button>
      </div>}
      <RecommendationRail products={picks} section="recommended" title="Best products for you" onDismiss={dismiss}
        description={saved.length > 0 || result?.personalized ? "From the categories you’ve been exploring." : undefined}
        topPick={saved.length > 0 || result?.personalized}
        empty={result || failed ? "No in-stock picks are available right now." : "Loading picks…"}
        action={<Link to="/?browse=1" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#255647] hover:underline">
            See all products <Icon name="next" className="size-4" />
          </Link>} />
      {related.length > 0 && <RecommendationRail products={related} relatedTo={relatedTo} section="home-related" onDismiss={dismiss}
        title={competitor ? `Comparable ${competitor} phones` : "More like your picks"} />}
    </>
  );
}
