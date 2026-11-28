import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getProducts, type Product } from "./services/productService";
import Header from "./components/Header";
import CatalogFilters from "./components/CatalogFilters";
import Icon from "./components/Icon";
import ProductCard from "./components/ProductCard";
import Recommendations from "./components/Recommendations";
import { useAuth } from "./context/AuthContext";
import { useCart } from "./context/CartContext";

const catalogCollator = new Intl.Collator("en-IN", { sensitivity: "base", numeric: true });

function readPrice(value: string) {
  return value && Number.isFinite(Number(value)) && Number(value) >= 0 ? value : "";
}

export default function App() {
  const [products, setProducts] = useState<Product[]>();
  const [error, setError] = useState(false);
  const [search, setSearch] = useSearchParams();
  const searchTerm = search.get("q") ?? "";
  const category = search.get("category") ?? "";
  const sort = search.get("sort") ?? "featured";
  const color = search.get("color") ?? "";
  const minPrice = readPrice(search.get("min") ?? "");
  const maxPrice = readPrice(search.get("max") ?? "");
  const { cart, addToCart, updateQuantity } = useCart();
  const { user, isLoading: isAuthLoading } = useAuth();

  useEffect(() => {
    let active = true;
    getProducts().then((data) => { if (active) setProducts(data); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(search);
    if (value && (key !== "sort" || value !== "featured")) next.set(key, value);
    else next.delete(key);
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
  const colors = [...new Set((products ?? []).flatMap((product) => product.color ? [product.color] : []))].sort(catalogCollator.compare);
  const query = searchTerm.trim().toLowerCase();
  const browsingAll = !query && !category && !color && !minPrice && !maxPrice;
  const featured = products?.find((product) => product.name === "Wireless Headphones" && product.image);
  const visible = (products ?? []).filter((product) => (!category || category === product.category)
    && (!color || (color === "__unspecified__" ? !product.color : product.color === color))
    && (!minPrice || product.price >= Number(minPrice))
    && (!maxPrice || product.price <= Number(maxPrice))
    && `${product.name} ${product.category} ${product.color ?? ""}`.toLowerCase().includes(query));
  if (sort === "price-low") visible.sort((a, b) => a.price - b.price);
  else if (sort === "price-high") visible.sort((a, b) => b.price - a.price);
  else if (sort === "rating") visible.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  else if (sort === "name-az") visible.sort((a, b) => catalogCollator.compare(a.name, b.name));
  else if (sort === "name-za") visible.sort((a, b) => catalogCollator.compare(b.name, a.name));
  else if (sort === "color") visible.sort((a, b) => Number(!a.color) - Number(!b.color)
    || catalogCollator.compare(a.color ?? "", b.color ?? "") || catalogCollator.compare(a.name, b.name));

  return (
    <div className="min-h-screen bg-[#f8f8f3] pb-24 text-slate-950">
      <Header searchTerm={searchTerm} onSearchChange={(value) => updateFilter("q", value)} />
      <main className="mx-auto max-w-[100rem] px-3 py-5 sm:px-6 md:py-7">
        {browsingAll && (
          <section className="grid overflow-hidden rounded-2xl bg-[#e7ebd6] text-[#12342b] sm:grid-cols-[1fr_14rem] lg:grid-cols-[1fr_22rem]">
            <div className="p-5 sm:p-7 lg:p-8">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">Explore the ShopVerse catalog</h1>
              <div className="mt-4 flex flex-wrap gap-2">
                <a href="#catalog-heading" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#12342b] px-4 text-sm font-semibold text-white hover:bg-[#205548]">
                  Shop all products <Icon name="next" className="size-4" />
                </a>
              </div>
            </div>
            {featured?.image && (
              <Link to={`/products/${featured.id}`} aria-label={`View ${featured.name}`}
                className="relative hidden min-h-36 overflow-hidden bg-white sm:block">
                <img src={featured.image} alt={featured.name} className="absolute inset-0 h-full w-full object-cover" />
                <span className="absolute bottom-3 right-3 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#12342b]">{featured.name}</span>
              </Link>
            )}
          </section>
        )}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[10.5rem_minmax(0,1fr)] lg:gap-7">
          <aside aria-label="Product categories" className="min-w-0 lg:sticky lg:top-4">
            <h2 className="mb-2 text-sm font-semibold text-[#12342b]">Categories</h2>
            <div className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
              {["", ...categories].map((option) => (
                <button key={option} type="button" aria-pressed={option === category}
                  onClick={() => updateFilter("category", option)}
                  className={`flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-medium ${option === category
                    ? "bg-[#dce9c6] text-[#12342b]" : "bg-white text-slate-700 hover:bg-[#edf0e2]"}`}>
                  {option || "All products"}
                  {option === category && <Icon name="next" className="hidden size-4 lg:block" />}
                </button>
              ))}
            </div>
          </aside>

          <div className="min-w-0">
            {browsingAll && !isAuthLoading && <Recommendations key={user?.id ?? "guest"} />}

            <section aria-labelledby="catalog-heading">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-[#deded5] pb-3">
                <div>
                  {browsingAll
                    ? <h2 id="catalog-heading" className="scroll-mt-4 text-xl font-bold sm:text-2xl">All products</h2>
                    : <h1 id="catalog-heading" className="scroll-mt-4 text-xl font-bold sm:text-2xl">{query ? `Results for “${searchTerm.trim()}”` : category || "Filtered products"}</h1>}
                  {products && <p className="mt-1 text-xs text-slate-600">{visible.length} {visible.length === 1 ? "product" : "products"}</p>}
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  Sort by
                  <select value={sort} onChange={(event) => updateFilter("sort", event.target.value)}
                    className="min-h-11 rounded-lg border border-[#deded5] bg-white px-2">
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
              <CatalogFilters key={`${minPrice}:${maxPrice}`} min={minPrice} max={maxPrice} color={color} colors={colors}
                hasUnspecifiedColor={Boolean(products?.some((product) => !product.color))}
                onPriceChange={updatePrice} onColorChange={(value) => updateFilter("color", value)} />

              {error ? <p role="alert">Products could not be loaded. Please refresh to try again.</p>
                : !products ? <p role="status">Loading products…</p>
                  : visible.length === 0 ? <div className="rounded-xl border border-[#deded5] bg-white p-5">
                    <p>No products match your filters.</p>
                    <button type="button" onClick={() => setSearch({}, { replace: true })}
                      className="mt-2 min-h-11 font-semibold text-[#17463a] underline">Clear filters</button>
                  </div>
                    : <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                      {visible.map((product) => (
                        <ProductCard key={product.id} product={product} onAddToCart={addToCart}
                          quantity={cart.find((item) => item.product.id === product.id)?.quantity ?? 0}
                          onUpdateQuantity={updateQuantity} />
                      ))}
                    </div>}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
