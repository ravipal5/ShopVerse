import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { getProducts, getRecommendations, type Product } from "./services/productService";
import {
  comparisonPlatform,
  normalizeCatalogQuery,
  phonePlatform,
  rankCatalogSearch,
  shortlistRelatedProducts,
} from "./services/catalogSearch";
import { detailFacets, productFacetValues } from "./services/catalogFacets";
import { readShoppingRequest } from "./services/shoppingRequest";
import Header from "./components/Header";
import CatalogFilters from "./components/CatalogFilters";
import Icon from "./components/Icon";
import ShopVerseLogo from "./components/ShopVerseLogo";
import ProductCard from "./components/ProductCard";
import { useShoppingAssistant } from "./context/ShoppingAssistantContext";
import { useAuth } from "./context/AuthContext";
import { useCart } from "./context/CartContext";

const catalogCollator = new Intl.Collator("en-IN", { sensitivity: "base", numeric: true });
const Recommendations = lazy(() => import("./components/Recommendations"));
const detailFilterKeys = detailFacets.map(([key]) => key);
const catalogFilterKeys = [
  "category",
  "color",
  "min",
  "max",
  "rating",
  "stock",
  ...detailFilterKeys,
];

function readPrice(value: string) {
  return value && Number.isFinite(Number(value)) && Number(value) >= 0 ? value : "";
}

export default function App() {
  const [products, setProducts] = useState<Product[]>();
  const [metadata, setMetadata] = useState<typeof import("./services/catalogMetadata")>();
  const [error, setError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [accountPicks, setAccountPicks] = useState<{ userId: number; ids: number[] }>();
  const [search, setSearch] = useSearchParams();
  const searchTerm = search.get("q") ?? "";
  const category = search.get("category") ?? "";
  const sort = search.get("sort") ?? "featured";
  const requestedColors = search.getAll("color");
  const minPrice = readPrice(search.get("min") ?? "");
  const maxPrice = readPrice(search.get("max") ?? "");
  const rating = search.get("rating") ?? "";
  const inStock = search.get("stock") === "1";
  const { cart, addToCart, updateQuantity } = useCart();
  const { user, isLoading: isAuthLoading } = useAuth();
  const { openAssistant, recentIds, rememberProducts, publishSearchResults } =
    useShoppingAssistant();
  const { search: locationSearch } = useLocation();
  const recentKey = `shopverse:discovery:${user?.id ?? "guest"}`;

  useEffect(() => {
    let active = true;
    getProducts()
      .then((data) => {
        if (active) setProducts(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  function retryProducts() {
    setError(false);
    setLoadAttempt((attempt) => attempt + 1);
  }

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(search);
    if (value && (key !== "sort" || value !== "featured")) next.set(key, value);
    else next.delete(key);
    setSearch(next, { replace: true });
  }

  function toggleFilterOption(key: string, value: string) {
    const next = new URLSearchParams(search);
    if (next.getAll(key).includes(value)) next.delete(key, value);
    else next.append(key, value);
    setSearch(next, { replace: true });
  }

  function updateSearchTerm(value: string) {
    const next = new URLSearchParams(search);
    if (normalizeCatalogQuery(value) !== normalizeCatalogQuery(searchTerm)) {
      for (const facet of catalogFilterKeys) next.delete(facet);
    }
    if (value) next.set("q", value);
    else next.delete("q");
    setSearch(next, { replace: true });
  }

  function updatePrice(min: string, max: string) {
    const next = new URLSearchParams(search);
    if (min) next.set("min", min);
    else next.delete("min");
    if (max) next.set("max", max);
    else next.delete("max");
    setSearch(next, { replace: true });
  }

  const categories = [...new Set(products?.map((product) => product.category))].sort();
  const query = normalizeCatalogQuery(searchTerm);
  const shoppingRequest = readShoppingRequest(searchTerm, categories);
  const isSearching = !!query;
  const userId = user?.id;

  useEffect(() => {
    if (userId == null || !isSearching) return;
    const controller = new AbortController();
    getRecommendations(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setAccountPicks({
            userId,
            ids: result.personalized ? result.products.map((product) => product.id) : [],
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [userId, isSearching]);

  const interestIds = [
    ...new Set([
      ...recentIds,
      ...(accountPicks && accountPicks.userId === userId ? accountPicks.ids : []),
    ]),
  ];
  const hasDetailFilters = detailFilterKeys.some((key) => search.has(key));
  const browsingAll =
    !query &&
    !category &&
    requestedColors.length === 0 &&
    !minPrice &&
    !maxPrice &&
    !rating &&
    !inStock &&
    !hasDetailFilters;
  const home = browsingAll && sort === "featured" && !search.has("browse");
  useEffect(() => {
    if (home || metadata) return;
    let active = true;
    void import("./services/catalogMetadata")
      .then((module) => {
        if (active) setMetadata(module);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [home, metadata]);
  const recentProducts = recentIds.flatMap((id) => {
    const product = products?.find((item) => item.id === id && item.availableQuantity > 0);
    return product ? [product] : [];
  });
  const searchQuery = shoppingRequest.budget
    ? shoppingRequest.query || shoppingRequest.category
    : query;
  const matches = query
    ? rankCatalogSearch(products ?? [], normalizeCatalogQuery(searchQuery), interestIds).filter(
        (product) => !shoppingRequest.budget || product.price <= shoppingRequest.budget,
      )
    : (products ?? []);
  const facetCategories = query
    ? [...new Set(matches.map((product) => product.category))].sort(catalogCollator.compare)
    : categories;
  const selectedCategory = query && !facetCategories.includes(category) ? "" : category;
  const categoryScope = matches.filter(
    (product) => !selectedCategory || product.category === selectedCategory,
  );
  const colors = [
    ...new Set(categoryScope.flatMap((product) => (product.color ? [product.color] : []))),
  ].sort(catalogCollator.compare);
  const hasUnspecifiedColor = categoryScope.some((product) => !product.color);
  const selectedColors = [...new Set(requestedColors)].filter((color) =>
    color === "__unspecified__" ? hasUnspecifiedColor : colors.includes(color),
  );
  const facetValues = new Map(
    categoryScope.map((product) => [
      product.id,
      productFacetValues(product, metadata?.getCatalogMetadata),
    ]),
  );
  const detailFilters = detailFacets.flatMap(([key, label]) => {
    const options = [...new Set([...facetValues.values()].flatMap((values) => values[key]))].sort(
      catalogCollator.compare,
    );
    const selected = [...new Set(search.getAll(key))].filter((value) => options.includes(value));
    return options.length ? [{ key, label, options, selected }] : [];
  });
  const selectedDetailFilters = detailFilters.filter(({ selected }) => selected.length > 0);
  const activeSearch = {
    ...shoppingRequest,
    category: selectedCategory || shoppingRequest.category,
    budget: Math.min(shoppingRequest.budget ?? Infinity, maxPrice ? Number(maxPrice) : Infinity),
    minimumPrice: minPrice ? Number(minPrice) : undefined,
    filters: Object.fromEntries([
      ...selectedDetailFilters.map(({ key, selected }) => [key, selected] as const),
      ...(selectedColors.length ? [["color", selectedColors] as const] : []),
    ]),
  };
  const recommendationSearch = {
    ...activeSearch,
    budget:
      Number.isFinite(activeSearch.budget) && activeSearch.budget > 0
        ? activeSearch.budget
        : undefined,
  };
  const ratingOptions = ["3", "4", "4.5"].filter((minimum) =>
    categoryScope.some((product) => (product.rating ?? 0) >= Number(minimum)),
  );
  const selectedRating = ratingOptions.includes(rating) ? rating : "";
  const showCategories = !query || facetCategories.length > 0;
  const showFilters = matches.length > 0 || !query;
  const categoryOptions =
    !query || facetCategories.length > 1 ? ["", ...facetCategories] : facetCategories;
  const activeCategory =
    selectedCategory || (query && facetCategories.length === 1 ? facetCategories[0] : "");
  const fitsFilters = (product: Product) =>
    (!selectedCategory || selectedCategory === product.category) &&
    (!selectedColors.length || selectedColors.includes(product.color || "__unspecified__")) &&
    (!minPrice || product.price >= Number(minPrice)) &&
    (!maxPrice || product.price <= Number(maxPrice)) &&
    (!selectedRating || (product.rating ?? 0) >= Number(selectedRating)) &&
    (!inStock || product.availableQuantity > 0) &&
    selectedDetailFilters.every(({ key, selected }) =>
      (facetValues.get(product.id) ?? productFacetValues(product, metadata?.getCatalogMetadata))[
        key
      ].some((value) => selected.includes(value)),
    );
  const ranked = matches.filter(fitsFilters);
  const comparison = query
    ? shortlistRelatedProducts((products ?? []).filter(fitsFilters), ranked)
    : [];
  const alternativePlatform = ranked.every((product) => phonePlatform(product))
    ? comparisonPlatform(ranked)
    : undefined;
  const visible = [...ranked];
  const searchSuggestions = query
    ? [
        ...new Set([
          ...categories.filter((item) => normalizeCatalogQuery(item).includes(query)),
          ...matches
            .filter((product) => normalizeCatalogQuery(product.name).includes(query))
            .map((product) => product.name),
        ]),
      ].slice(0, 5)
    : categories.filter((item) => ["Sunglasses", "Smartphones", "Laptops"].includes(item));
  if (sort === "price-low") visible.sort((a, b) => a.price - b.price);
  else if (sort === "price-high") visible.sort((a, b) => b.price - a.price);
  else if (sort === "rating") visible.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  else if (sort === "name-az") visible.sort((a, b) => catalogCollator.compare(a.name, b.name));
  else if (sort === "name-za") visible.sort((a, b) => catalogCollator.compare(b.name, a.name));
  else if (sort === "color")
    visible.sort(
      (a, b) =>
        Number(!a.color) - Number(!b.color) ||
        catalogCollator.compare(a.color ?? "", b.color ?? "") ||
        catalogCollator.compare(a.name, b.name),
    );

  useEffect(() => {
    publishSearchResults(locationSearch, home ? [] : visible);
  });

  return (
    <div className="min-h-screen bg-[#f6f8f5] pb-24 text-slate-950">
      <Header
        searchTerm={searchTerm}
        onSearchChange={updateSearchTerm}
        suggestions={searchSuggestions}
        onSearchSuggestion={(value) => {
          setSearch({ q: value });
          rememberProducts(
            rankCatalogSearch(products ?? [], normalizeCatalogQuery(value), interestIds),
            readShoppingRequest(value, categories),
          );
        }}
        onSearchSubmit={() => {
          if (query || selectedCategory) rememberProducts(ranked, recommendationSearch);
          else if (home) setSearch({ browse: "1" });
        }}
      />
      <main
        className={`mx-auto px-3 py-5 sm:px-6 md:py-7 ${home ? "max-w-[78rem]" : "max-w-[100rem]"}`}
      >
        {error ? (
          <div className="rounded-xl border border-[#deded5] bg-white p-5">
            <p role="alert" className="text-slate-800">
              Products could not be loaded. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={retryProducts}
              className="mt-3 min-h-11 rounded-lg bg-[#17463a] px-4 font-semibold text-white"
            >
              Retry loading products
            </button>
          </div>
        ) : home ? (
          isAuthLoading || !products ? (
            <p role="status">Loading storefront…</p>
          ) : (
            <Suspense fallback={<p role="status">Loading storefront…</p>}>
              <Recommendations
                key={recentKey}
                signedIn={!!user}
                recent={recentProducts}
                catalog={products ?? []}
                onAssistant={openAssistant}
                onChooseCategory={(category) =>
                  rememberProducts(
                    rankCatalogSearch(products ?? [], normalizeCatalogQuery(category), interestIds),
                    { category, query: "" },
                  )
                }
                fallback={(products ?? [])
                  .filter((product) => product.availableQuantity > 0)
                  .slice(0, 4)}
              />
            </Suspense>
          )
        ) : (
          <div
            className={`grid items-start gap-5 lg:gap-7 ${showFilters ? "lg:grid-cols-[16rem_minmax(0,1fr)]" : ""}`}
          >
            <Link
              to="/"
              onClick={() => {
                if (query || selectedCategory) rememberProducts(ranked, recommendationSearch);
              }}
              className="col-span-full inline-flex min-h-10 w-fit items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#255649] hover:bg-[#eaf2eb]"
            >
              <Icon name="previous" className="size-4" /> Back to homepage
            </Link>
            {showFilters && (
              <aside
                aria-label="Categories and filters"
                className="min-w-0 lg:sticky lg:top-4 lg:col-start-1 lg:row-start-2"
              >
                <button
                  type="button"
                  aria-expanded={mobileFiltersOpen}
                  aria-controls="catalog-sidebar"
                  onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
                  className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#deded5] bg-white px-4 text-sm font-semibold text-[#12342b] lg:hidden"
                >
                  Categories and filters{" "}
                  <Icon
                    name="chevron"
                    className={`size-4 ${mobileFiltersOpen ? "rotate-180" : ""}`}
                  />
                </button>
                <div
                  id="catalog-sidebar"
                  className={`${mobileFiltersOpen ? "block" : "hidden"} mt-2 rounded-xl border border-[#deded5] bg-white px-4 py-3 lg:mt-0 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto`}
                >
                  {showCategories && (
                    <section
                      aria-label={query ? "Categories in search results" : "Product categories"}
                      className="mb-3"
                    >
                      <h2 className="mb-2 text-sm font-semibold text-[#12342b]">
                        {query ? "Categories in results" : "Categories"}
                      </h2>
                      <div className="flex gap-1.5 overflow-x-auto lg:max-h-52 lg:flex-col lg:overflow-y-auto">
                        {categoryOptions.map((option) => (
                          <button
                            key={option}
                            type="button"
                            aria-pressed={option === activeCategory}
                            onClick={() => {
                              const next = new URLSearchParams(search);
                              if (!query) next.set("browse", "1");
                              if (option) next.set("category", option);
                              else next.delete("category");
                              for (const key of detailFilterKeys) next.delete(key);
                              for (const color of requestedColors) {
                                if (
                                  !matches.some(
                                    (product) =>
                                      (!option || product.category === option) &&
                                      (product.color || "__unspecified__") === color,
                                  )
                                )
                                  next.delete("color", color);
                              }
                              setSearch(next, { replace: true });
                            }}
                            className={`flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-medium ${
                              option === activeCategory
                                ? "bg-[#dce9c6] text-[#12342b]"
                                : "bg-white text-slate-700 hover:bg-[#edf0e2]"
                            }`}
                          >
                            {option || (query ? "All matches" : "All products")}
                            {option === activeCategory && (
                              <Icon name="next" className="hidden size-4 lg:block" />
                            )}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  <h2 className="mb-1.5 text-sm font-semibold text-[#12342b]">Filters</h2>
                  <CatalogFilters
                    key={query}
                    min={minPrice}
                    max={maxPrice}
                    selectedColors={selectedColors}
                    colors={colors}
                    hasUnspecifiedColor={hasUnspecifiedColor}
                    detailFilters={detailFilters}
                    rating={selectedRating}
                    ratingOptions={ratingOptions}
                    inStock={inStock}
                    showAvailability={
                      categoryScope.some((product) => product.availableQuantity > 0) || inStock
                    }
                    onPriceChange={updatePrice}
                    onFilterChange={updateFilter}
                    onToggleOption={toggleFilterOption}
                  />
                </div>
              </aside>
            )}

            <div className={`min-w-0 lg:row-start-2 ${showFilters ? "lg:col-start-2" : ""}`}>
              <section aria-labelledby="catalog-heading">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-[#deded5] pb-3">
                  <div>
                    {browsingAll ? (
                      <h1
                        id="catalog-heading"
                        className="scroll-mt-4 text-xl font-bold sm:text-2xl"
                      >
                        All products
                      </h1>
                    ) : (
                      <h1
                        id="catalog-heading"
                        className="scroll-mt-4 text-xl font-bold sm:text-2xl"
                      >
                        {query
                          ? `Results for “${searchTerm.trim()}”`
                          : category || "Filtered products"}
                      </h1>
                    )}
                    {products && (
                      <p className="mt-1 text-xs text-slate-600">
                        {visible.length} {visible.length === 1 ? "product" : "products"}
                      </p>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    Sort by
                    <select
                      value={sort}
                      onChange={(event) => updateFilter("sort", event.target.value)}
                      className="min-h-11 rounded-lg border border-[#deded5] bg-white px-2"
                    >
                      <option value="featured">Featured</option>
                      <option value="price-low">Price: Low to high</option>
                      <option value="price-high">Price: High to low</option>
                      <option value="rating">Highest rated</option>
                      <option value="name-az">Name: A–Z</option>
                      <option value="name-za">Name: Z–A</option>
                      <option value="color">Color: A–Z</option>
                    </select>
                  </label>
                </div>
                {!products ? (
                  <p role="status">Loading products…</p>
                ) : visible.length === 0 ? (
                  <div className="rounded-xl border border-[#deded5] bg-white p-5">
                    <p>No products match your filters.</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4">
                      <button
                        type="button"
                        onClick={() =>
                          setSearch(query ? { q: searchTerm } : { browse: "1" }, { replace: true })
                        }
                        className="min-h-11 font-semibold text-[#17463a] underline"
                      >
                        Clear filters
                      </button>
                      <button
                        type="button"
                        onClick={openAssistant}
                        className="inline-flex min-h-11 items-center gap-2 font-semibold text-[#17463a] hover:underline"
                      >
                        <ShopVerseLogo className="size-6" /> Ask AI Assistant
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                    {visible.map((product, index) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        onAddToCart={addToCart}
                        recommendationLabel={
                          query &&
                          sort === "featured" &&
                          index === 0 &&
                          product.availableQuantity > 0
                            ? "Best match"
                            : undefined
                        }
                        onSelect={
                          query || selectedCategory
                            ? () =>
                                rememberProducts(ranked, {
                                  ...recommendationSearch,
                                  category: product.category,
                                })
                            : undefined
                        }
                        quantity={
                          cart.find((item) => item.product.id === product.id)?.quantity ?? 0
                        }
                        onUpdateQuantity={updateQuantity}
                      />
                    ))}
                  </div>
                )}
              </section>
              {comparison.length > 0 && (
                <section
                  aria-labelledby="search-comparison-heading"
                  className="mt-8 border-t border-[#dbe6dd] pt-5"
                >
                  <h2 id="search-comparison-heading" className="text-xl font-bold text-[#1b362d]">
                    {alternativePlatform
                      ? `Comparable ${alternativePlatform} phones`
                      : "Comparable alternatives"}
                  </h2>
                  <p className="mt-1 text-sm text-[#52665b]">
                    In-stock options in a similar price range.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {comparison.map((item) => (
                      <ProductCard
                        key={item.id}
                        section="home-related"
                        product={item}
                        onAddToCart={addToCart}
                        onUpdateQuantity={updateQuantity}
                        onSelect={() => rememberProducts(ranked)}
                        quantity={cart.find(({ product }) => product.id === item.id)?.quantity ?? 0}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
