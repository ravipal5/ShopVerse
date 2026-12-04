import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getRecommendations, saveRecommendationDismissal, type ExplainedRecommendation, type Product, type RecommendationResult } from "../services/productService";
import { comparablePrice, normalizeCatalogQuery, phonePlatform, shortlistRelatedProducts } from "../services/catalogSearch";
import RecommendationRail from "./RecommendationRail";
import InterestBudgetNotice from "./InterestBudgetNotice";
import FeaturedProductCarousel from "./FeaturedProductCarousel";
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

function alternativeFits(lead: Product, candidate: Product) {
  const platform = phonePlatform(lead);
  return !platform || phonePlatform(candidate) === platform || comparablePrice(lead, candidate);
}

export default function Recommendations({ signedIn, recent, catalog, fallback, onAssistant, onChooseCategory }: {
  signedIn: boolean; recent: Product[]; catalog: Product[]; fallback: Product[]; onAssistant: () => void;
  onChooseCategory: (category: string) => void;
}) {
  const { user } = useAuth();
  const dismissalKey = `shopverse:discovery-dismissed:${user?.id ?? "guest"}`;
  const [result, setResult] = useState<RecommendationResult>();
  const [failed, setFailed] = useState(false);
  const [dismissed, setDismissed] = useState(() => readDismissed(dismissalKey));
  const [lastDismissal, setLastDismissal] = useState<Product>();
  const [budgetUpdate, setBudgetUpdate] = useState(0);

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
  }, [lastDismissal, budgetUpdate]);

  function storeDismissed(ids: number[]) {
    setDismissed(ids);
    try {
      localStorage.setItem(dismissalKey, JSON.stringify(ids));
    } catch {
      // Keep the shopper's adjustments available for this visit.
    }
  }

  function dismiss(product: Product) {
    if (user && result) {
      setResult({ ...result, dismissedProductIds: [...new Set([...(result.dismissedProductIds ?? []), product.id])] });
      saveRecommendationDismissal(user.id, product.id, true);
    } else {
      storeDismissed([...new Set([...readDismissed(dismissalKey), ...dismissed, product.id])]);
      if (user) saveRecommendationDismissal(user.id, product.id, true);
    }
    setLastDismissal(product);
  }

  const purchased = new Set(result?.purchasedProductIds ?? []);
  const hidden = new Set([...dismissed, ...(result?.dismissedProductIds ?? [])]);
  const interests = new Map(result?.interests?.map((interest) => [interest.category, interest]) ?? []);
  const allowed = (product: Product) => {
    const interest = interests.get(product.category);
    return product.availableQuantity > 0 && !purchased.has(product.id) && !hidden.has(product.id)
      && product.price <= (interest?.budget ?? Infinity) && product.price >= (interest?.minimumPrice ?? 0);
  };
  const loading = signedIn && !result && !failed;
  const groups = new Map<string, { category: string; lead: ExplainedRecommendation; alternatives: ExplainedRecommendation[] }>();
  for (const { category, items } of result?.groups ?? []) {
    const [lead, ...others] = items.filter(({ product }) => allowed(product));
    if (lead) groups.set(normalizeCatalogQuery(category), { category, lead,
      alternatives: others.filter(({ product }) => alternativeFits(lead.product, product)).slice(0, 3) });
  }
  if (!loading && recent.length) {
    const available = catalog.filter(allowed);
    for (const product of recent) {
      const category = normalizeCatalogQuery(product.category);
      if (!allowed(product) || groups.has(category) || interests.has(product.category)) continue;
      const matches = new Map<number, ExplainedRecommendation>();
      for (const candidate of recent) {
        if (candidate.id !== product.id && normalizeCatalogQuery(candidate.category) === category
          && allowed(candidate) && alternativeFits(product, candidate)) {
          matches.set(candidate.id, { product: candidate, reason: "From a recent product search." });
        }
      }
      for (const candidate of shortlistRelatedProducts(available, [product], 3)) {
        if (!matches.has(candidate.id)) {
          matches.set(candidate.id, { product: candidate, reason: "A comparable option in this category." });
        }
      }
      groups.set(category, { category: product.category, lead: { product, reason: "From a recent product search." },
        alternatives: [...matches.values()].slice(0, 3) });
    }
  }
  const interestGroups = [...groups.values()];
  const blockedInterests = (result?.interests ?? []).filter((interest) => interest.noMatchesInPriceRange);
  const picks = interestGroups.length ? interestGroups.map(({ lead }) => lead)
    : blockedInterests.length ? [] : (result?.products ?? (failed ? fallback : [])).filter(allowed).map((product) => ({ product }));
  const featured = picks.map(({ product }) => product).filter((product) => product.image);
  if (featured.length === 1) {
    featured.push(...interestGroups.flatMap((group) => group.alternatives)
      .map(({ product }) => product).filter((product) => product.image).slice(0, 3));
  }
  const alternatives = interestGroups.filter((group) => group.alternatives.length > 0);
  const firstVisit = !loading && !interests.size && !recent.length;
  const availableCategories = new Set(catalog.filter((product) => product.availableQuantity > 0).map((product) => product.category));
  const starterCategories = firstVisit ? [...new Set([
    "Smartphones", "Laptops", "Sunglasses", "Beauty", "Furniture", "Kitchen Accessories", ...availableCategories,
  ])].filter((category) => availableCategories.has(category)).slice(0, 6) : [];
  const generalPicks: ExplainedRecommendation[] = [];
  if (blockedInterests.length) {
    const excluded = new Set([...blockedInterests.map(({ category }) => category), ...interestGroups.map(({ category }) => category)]);
    for (const product of catalog.filter(allowed).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))) {
      if (excluded.has(product.category)) continue;
      generalPicks.push({ product });
      excluded.add(product.category);
      if (generalPicks.length === 4) break;
    }
  }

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
        {featured.length > 0 && <FeaturedProductCarousel key={featured.map((product) => product.id).join(",")} products={featured} />}
      </section>
      {starterCategories.length > 0 && <section aria-labelledby="starter-categories" className="mt-6">
        <h2 id="starter-categories" className="mb-2 text-base font-semibold text-[#12342b]">Start with a category</h2>
        <div className="flex flex-wrap gap-2">
          {starterCategories.map((category) => <Link key={category}
            to={`/?${new URLSearchParams({ browse: "1", category })}`} onClick={() => onChooseCategory(category)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#d4e0d5] bg-white px-4 text-sm font-medium text-[#255647] hover:border-[#84a695] hover:bg-[#eef4eb]">
            {category} <Icon name="next" className="size-3.5" />
          </Link>)}
        </div>
      </section>}
      {lastDismissal && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce6dc] bg-white px-3 text-sm text-[#3f5850]">
        <p role="status">{lastDismissal.name} removed from your picks.</p>
        <button type="button" onClick={() => {
          storeDismissed([...new Set([...readDismissed(dismissalKey), ...dismissed])].filter((id) => id !== lastDismissal.id));
          if (result) setResult({ ...result,
            dismissedProductIds: (result.dismissedProductIds ?? []).filter((id) => id !== lastDismissal.id) });
          if (user) saveRecommendationDismissal(user.id, lastDismissal.id, false);
          setLastDismissal(undefined);
        }} className="min-h-11 px-2 font-semibold text-[#255647] hover:underline">Undo</button>
      </div>}
      {budgetUpdate > 0 && <p role="status" className="mt-3 text-sm font-medium text-[#255647]">Budget saved.</p>}
      {user && blockedInterests.map((interest) => <InterestBudgetNotice key={interest.category} interest={interest} accountId={user.id}
        onSaved={() => setBudgetUpdate((version) => version + 1)} />)}
      {(picks.length > 0 || blockedInterests.length === 0) && <RecommendationRail items={picks} section="recommended" title="Best products for you" onDismiss={dismiss}
        description={interestGroups.length ? "Top matches from the categories you’ve been exploring." : undefined}
        topPick={interestGroups.length > 0}
        empty={result || failed ? "No in-stock picks are available right now." : "Loading picks…"}
        action={<Link to="/?browse=1" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#255647] hover:underline">
            See all products <Icon name="next" className="size-4" />
          </Link>} />}
      {alternatives.length > 0 && <section aria-labelledby="interest-alternatives" className="mt-8">
        <h2 id="interest-alternatives" className="text-xl font-bold tracking-tight text-[#1b362d] sm:text-2xl">More like your picks</h2>
        {alternatives.map(({ category, alternatives: items }) =>
          <RecommendationRail key={category} items={items} section="home-related" title={`More in ${category}`} onDismiss={dismiss}
            action={<Link to={`/?${new URLSearchParams({ browse: "1", category })}`}
              className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#255647] hover:underline">
              Browse category <Icon name="next" className="size-4" />
            </Link>} />)}
      </section>}
      {blockedInterests.length > 0 && <RecommendationRail items={generalPicks} section="general" title="General catalog picks" onDismiss={dismiss}
        empty="Browse the catalog to see what’s available."
        action={<Link to="/?browse=1" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#255647] hover:underline">
          Browse catalog <Icon name="next" className="size-4" />
        </Link>} />}
    </>
  );
}
