import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import Icon from "../components/Icon";
import ProductCard from "../components/ProductCard";
import ProductGallery from "../components/ProductGallery";
import ProductReviews from "../components/ProductReviews";
import PremiumCartActions from "../components/PremiumCartActions";
import WishlistButton from "../components/WishlistButton";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { formatOrderPrice } from "../services/orderService";
import {
  comparablePrice,
  comparisonPlatform,
  phonePlatform,
  shortlistRelatedProducts,
} from "../services/catalogSearch";
import {
  getProductById,
  getProductDetailData,
  isSingleUnitProduct,
  maxProductQuantity,
  productStockLabel,
  recordProductInteraction,
  type Product,
} from "../services/productService";

const ProductSpecifications = lazy(() => import("../components/ProductSpecifications"));

export default function ProductDetails() {
  const { productId } = useParams();
  return <ProductDetailContent key={productId} id={Number(productId)} />;
}

function ProductDetailContent({ id }: { id: number }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cart, addToCart, updateQuantity, removeFromCart } = useCart();
  const [product, setProduct] = useState<Product>();
  const [related, setRelated] = useState<Product[]>([]);
  const relatedTrack = useRef<HTMLDivElement>(null);
  const [relatedArrows, setRelatedArrows] = useState({ previous: false, next: false });
  const [error, setError] = useState("");
  const lastView = useRef("");
  const state = location.state as { returnTo?: string; previousReturnTo?: string } | null;
  const returnTo =
    state?.returnTo ?? (Number.isSafeInteger(id) && id > 0 ? `/#product-${id}` : "/");

  useEffect(() => {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    getProductById(id, signal)
      .then((item) => {
        if (!signal.aborted) setProduct(item);
      })
      .catch((cause: Error) => {
        if (!signal.aborted) setError(cause.message);
      });
    getProductDetailData<Product[]>(id, "related", signal)
      .then((items) => {
        if (!signal.aborted) setRelated(items);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [id, location.hash]);

  useEffect(() => {
    const track = relatedTrack.current;
    if (!track) return;
    const syncArrows = () => {
      const previous = track.scrollLeft > 2;
      const next = track.scrollLeft + track.clientWidth < track.scrollWidth - 2;
      setRelatedArrows((current) =>
        current.previous === previous && current.next === next ? current : { previous, next },
      );
    };
    const resize = new ResizeObserver(syncArrows);
    resize.observe(track);
    track.addEventListener("scroll", syncArrows, { passive: true });
    return () => {
      resize.disconnect();
      track.removeEventListener("scroll", syncArrows);
    };
  }, [product, related]);

  function moveRelated(direction: number) {
    const track = relatedTrack.current;
    if (!track || track.children.length < 2) return;
    const step =
      track.children[1].getBoundingClientRect().left -
      track.children[0].getBoundingClientRect().left;
    track.scrollBy({
      left: direction * step,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  useEffect(() => {
    if (!user || !product) return;
    const view = `${user.id}:${location.key}:${product.id}`;
    if (lastView.current === view) return;
    lastView.current = view;
    recordProductInteraction(product.id, "PRODUCT_VIEW");
  }, [location.key, product, user]);

  const count = cart.find((item) => item.product.id === id)?.quantity ?? 0;
  const platform = product && phonePlatform(product);
  const matching = product ? shortlistRelatedProducts(related, [product], 3) : [];
  const shortlistIds = new Set(matching.map((item) => item.id));
  const family = platform
    ? related.filter((item) => phonePlatform(item) === platform)
    : [...matching, ...related.filter((item) => !shortlistIds.has(item.id))];
  const competitors = platform ? matching : [];
  const competitor = product && comparisonPlatform([product]);
  const limit = product ? maxProductQuantity(product) : 0;
  const images = [
    ...new Set(
      [product?.image, ...(product?.galleryImages ?? [])].filter((url): url is string =>
        Boolean(url?.trim()),
      ),
    ),
  ];

  async function buyNow(item: Product) {
    if (!count && !(await addToCart(item))) return;
    navigate(`/checkout?buy=${item.id}`);
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-3 pb-24 pt-4 sm:px-6 sm:pt-7">
      <Link
        to={returnTo}
        state={state?.previousReturnTo ? { returnTo: state.previousReturnTo } : undefined}
        className="mb-5 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-blue-900 hover:bg-slate-100"
      >
        <Icon name="previous" /> Back to product selection
      </Link>
      {!product ? (
        error || !Number.isSafeInteger(id) || id <= 0 ? (
          <p role="alert" className="text-red-700">
            {error || "Product not found."}
          </p>
        ) : (
          <p role="status">Loading product…</p>
        )
      ) : (
        <>
          <ProductGallery name={product.name} images={images}>
            <section
              aria-labelledby="product-title"
              className="min-w-0 self-start rounded-2xl border border-[#deded5] bg-white p-5 sm:p-7 lg:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-2">
                  <p className="text-sm font-semibold text-[#306253]">{product.category}</p>
                  <h1
                    id="product-title"
                    className="break-words text-3xl font-semibold leading-tight tracking-tight text-[#12342b] sm:text-4xl lg:text-5xl"
                  >
                    {product.name}
                  </h1>
                </div>
                <WishlistButton product={product} />
              </div>
              {product.rating != null && (
                <p className="mt-3 text-sm text-amber-800">
                  {product.specifications?.["Rating basis"] ? "Editorial rating" : "Catalog rating"}
                  : ★ {product.rating} / 5
                </p>
              )}
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#e5e5dd] pt-5">
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="text-3xl font-semibold tracking-tight text-slate-950">
                    {formatOrderPrice(product.price)}
                  </span>
                  {product.originalPrice != null && product.originalPrice > product.price && (
                    <span className="text-sm text-slate-500 line-through">
                      {formatOrderPrice(product.originalPrice)}
                    </span>
                  )}
                </div>
                <p
                  role="status"
                  className={`rounded-full px-3 py-1 text-sm font-medium ${
                    product.availableQuantity < 5
                      ? "bg-amber-50 text-amber-900"
                      : "bg-emerald-50 text-emerald-900"
                  }`}
                >
                  {productStockLabel(product.availableQuantity) || "In stock"}
                </p>
              </div>
              {isSingleUnitProduct(product) && (
                <p className="mt-2 text-sm text-slate-600">Limit one per order</p>
              )}
              <div className={`mt-5 grid gap-2.5 ${count === 0 ? "grid-cols-2" : ""}`}>
                {count > 0 && limit === 1 ? (
                  <PremiumCartActions product={product} />
                ) : count > 0 ? (
                  <>
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
                      <div
                        role="group"
                        aria-label="Cart quantity"
                        className="inline-grid min-h-12 grid-cols-[2.5rem_1.75rem_2.5rem] items-stretch overflow-hidden rounded-xl border border-[#c6d3cb] bg-[#f4f7f4] text-[#17463a]"
                      >
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => updateQuantity(product.id, -1)}
                          disabled={count <= 1}
                          className="grid place-items-center hover:bg-emerald-100 disabled:opacity-35"
                        >
                          <Icon name="minus" className="size-4" />
                        </button>
                        <span
                          aria-live="polite"
                          className="grid place-items-center text-sm font-semibold tabular-nums"
                        >
                          {count}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => addToCart(product)}
                          disabled={count >= limit}
                          className="grid place-items-center hover:bg-emerald-100 disabled:opacity-35"
                        >
                          <Icon name="plus" className="size-4" />
                        </button>
                      </div>
                      <Link
                        to="/cart"
                        className="inline-flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#c6d3cb] px-2 text-center text-sm font-semibold text-[#17463a] hover:bg-emerald-50 sm:gap-2 sm:px-4"
                      >
                        <Icon name="cart" className="size-4 shrink-0" /> Go to cart
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(product.id)}
                      className="inline-flex min-h-10 items-center gap-1.5 justify-self-start rounded-lg px-1.5 text-sm font-medium text-red-800 hover:bg-red-50"
                    >
                      <Icon name="trash" className="size-4" /> Remove from cart
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => addToCart(product)}
                    disabled={limit === 0}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#c6d3cb] px-2 text-sm font-semibold text-[#17463a] hover:bg-emerald-50 disabled:opacity-40 sm:gap-2 sm:px-4"
                  >
                    <Icon name="cart" className="size-4 shrink-0" /> Add to cart
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => buyNow(product)}
                  disabled={limit === 0}
                  className="min-h-12 rounded-xl bg-[#17463a] px-3 text-sm font-semibold text-white hover:bg-[#12342b] disabled:opacity-40 sm:px-6"
                >
                  Buy now
                </button>
              </div>
            </section>
          </ProductGallery>
          <Suspense
            fallback={
              <p role="status" className="mt-8">
                Loading product details…
              </p>
            }
          >
            <ProductSpecifications product={product} />
          </Suspense>
          <ProductReviews productId={product.id} />
          {family.length > 0 && (
            <section
              aria-labelledby="related-heading"
              className="mt-10 rounded-2xl border border-[#dce6dc] bg-[#f5f8f4] p-3 sm:p-6"
            >
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2
                    id="related-heading"
                    className="text-xl font-bold tracking-tight text-[#193c31] sm:text-2xl"
                  >
                    {platform === "iPhone"
                      ? "More iPhones"
                      : platform === "Android"
                        ? "More Android phones"
                        : `More in ${product.category}`}
                  </h2>
                  <p className="mt-1 text-sm text-[#52665b]">
                    Ranked alternatives with in-stock items first.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <Link
                    to={`/?${new URLSearchParams({ browse: "1", category: product.category })}`}
                    className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#255649] hover:underline"
                  >
                    Browse category <Icon name="next" className="size-4" />
                  </Link>
                  {family.length > 1 && (
                    <div role="group" aria-label="Browse related products" className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous related products"
                        aria-controls="related-products"
                        disabled={!relatedArrows.previous}
                        onClick={() => moveRelated(-1)}
                        className="grid size-11 place-items-center rounded-full border border-[#c6d6cb] bg-white text-[#255649] hover:bg-[#e4efe6] disabled:opacity-40"
                      >
                        <Icon name="previous" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next related products"
                        aria-controls="related-products"
                        disabled={!relatedArrows.next}
                        onClick={() => moveRelated(1)}
                        className="grid size-11 place-items-center rounded-full bg-[#17463a] text-white hover:bg-[#12342b] disabled:opacity-40"
                      >
                        <Icon name="next" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div
                id="related-products"
                ref={relatedTrack}
                className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [&>*]:shrink-0 [&>*]:basis-[78%] [&>*]:snap-start sm:gap-4 sm:[&>*]:basis-[calc((100%_-_1rem)/2)] lg:[&>*]:basis-[calc((100%_-_2rem)/3)]"
              >
                {family.map((item, index) => (
                  <ProductCard
                    key={item.id}
                    section="related"
                    product={item}
                    onAddToCart={addToCart}
                    recommendationLabel={
                      index === 0 && item.availableQuantity > 0 && comparablePrice(product, item)
                        ? "Top alternative"
                        : undefined
                    }
                    quantity={
                      cart.find(({ product: entry }) => entry.id === item.id)?.quantity ?? 0
                    }
                    onUpdateQuantity={updateQuantity}
                  />
                ))}
              </div>
            </section>
          )}
          {competitors.length > 0 && (
            <section
              aria-labelledby="product-comparison-heading"
              className="mt-7 rounded-2xl border border-[#dce6dc] bg-[#f5f8f4] p-3 sm:p-6"
            >
              <h2
                id="product-comparison-heading"
                className="text-xl font-bold tracking-tight text-[#193c31] sm:text-2xl"
              >
                Comparable {competitor} phones
              </h2>
              <p className="mt-1 text-sm text-[#52665b]">
                In-stock options in a similar price range.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {competitors.map((item) => (
                  <ProductCard
                    key={item.id}
                    section="related"
                    product={item}
                    onAddToCart={addToCart}
                    onUpdateQuantity={updateQuantity}
                    quantity={
                      cart.find(({ product: entry }) => entry.id === item.id)?.quantity ?? 0
                    }
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
