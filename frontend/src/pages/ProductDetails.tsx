import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import Icon from "../components/Icon";
import ProductCard from "../components/ProductCard";
import ProductGallery from "../components/ProductGallery";
import ProductReviews from "../components/ProductReviews";
import PremiumCartActions from "../components/PremiumCartActions";
import WishlistButton from "../components/WishlistButton";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { getProductById, getProductDetailData, isSingleUnitProduct, maxProductQuantity, productStockLabel, recordProductInteraction,
  type Product } from "../services/productService";

export default function ProductDetails() {
  const { productId } = useParams();
  return <ProductDetailContent key={productId} id={Number(productId)} />;
}

function ProductDetailContent({ id }: { id: number }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cart, addToCart, updateQuantity } = useCart();
  const [product, setProduct] = useState<Product>();
  const [related, setRelated] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const lastView = useRef("");
  const state = location.state as { returnTo?: string; previousReturnTo?: string } | null;
  const returnTo = state?.returnTo ?? (Number.isSafeInteger(id) && id > 0 ? `/#product-${id}` : "/");

  useEffect(() => {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    getProductById(id, signal).then((item) => { if (!signal.aborted) setProduct(item); })
      .catch((cause: Error) => { if (!signal.aborted) setError(cause.message); });
    getProductDetailData<Product[]>(id, "related", signal)
      .then((items) => { if (!signal.aborted) setRelated(items); }).catch(() => {});
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [id, location.hash]);

  useEffect(() => {
    if (!user || !product) return;
    const view = `${user.id}:${location.key}:${product.id}`;
    if (lastView.current === view) return;
    lastView.current = view;
    recordProductInteraction(product.id, "PRODUCT_VIEW");
  }, [location.key, product, user]);

  const count = cart.find((item) => item.product.id === id)?.quantity ?? 0;
  const limit = product ? maxProductQuantity(product) : 0;
  const images = [...new Set([product?.image, ...(product?.galleryImages ?? [])]
    .filter((url): url is string => Boolean(url?.trim())))];

  async function buyNow(item: Product) {
    if (!count && !await addToCart(item)) return;
    navigate(`/checkout?buy=${item.id}`);
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-3 pb-24 pt-4 sm:px-6 sm:pt-8">
      <Link to={returnTo} state={state?.previousReturnTo ? { returnTo: state.previousReturnTo } : undefined}
        className="mb-5 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-blue-900 hover:bg-slate-100">
        <Icon name="previous" /> Back to product selection
      </Link>
      {!product ? (
        error || !Number.isSafeInteger(id) || id <= 0
          ? <p role="alert" className="text-red-700">{error || "Product not found."}</p>
          : <p role="status">Loading product…</p>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2 lg:gap-10">
            <ProductGallery name={product.name} images={images} />
            <section className="min-w-0 space-y-4">
              <p className="text-sm font-medium text-slate-600">{product.category}</p>
              <div className="flex items-start justify-between gap-3">
                <h1 className="min-w-0 break-words text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{product.name}</h1>
                <WishlistButton product={product} />
              </div>
              {product.rating != null && <p className="text-sm text-amber-800">Catalog rating: ★ {product.rating} / 5</p>}
              <p className="flex flex-wrap items-baseline gap-3">
                <span className="text-2xl font-bold text-blue-950">₹{product.price.toLocaleString("en-IN")}</span>
                {product.originalPrice != null && product.originalPrice > product.price &&
                  <span className="text-sm text-slate-500 line-through">₹{product.originalPrice.toLocaleString("en-IN")}</span>}
              </p>
              <p role="status" className={product.availableQuantity < 5 ? "font-semibold text-amber-900" : "text-emerald-800"}>
                {productStockLabel(product.availableQuantity) || "In stock"}
              </p>
              {isSingleUnitProduct(product) && <p className="text-sm text-slate-600">Limit one per order</p>}
              <div className="flex flex-wrap gap-2">
                {count > 0 && limit === 1 ? (
                  <PremiumCartActions product={product} />
                ) : count > 0 ? (
                  <>
                    <button type="button" onClick={() => addToCart(product)} disabled={count >= limit}
                      className="min-h-11 rounded-lg border border-slate-300 px-4 font-semibold text-blue-950 disabled:opacity-40">
                      Add one more
                    </button>
                    <Link to="/cart" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 font-semibold text-blue-950">
                      <Icon name="cart" /> Go to cart ({count})
                    </Link>
                  </>
                ) : (
                  <button type="button" onClick={() => addToCart(product)} disabled={limit === 0}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 font-semibold text-blue-950 disabled:opacity-40">
                    <Icon name="cart" /> Add to cart
                  </button>
                )}
                <button type="button" onClick={() => buyNow(product)} disabled={limit === 0}
                  className="min-h-11 rounded-lg bg-blue-950 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-40">Buy now</button>
              </div>
              <div className="border-t border-slate-200 pt-4">
                <h2 className="font-semibold text-slate-950">Product information</h2>
                {product.description && <p className="mt-2 whitespace-pre-wrap break-words text-slate-700">{product.description}</p>}
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-slate-600">Category</dt><dd>{product.category}</dd>
                  {product.color && <><dt className="text-slate-600">Color</dt><dd>{product.color}</dd></>}
                  <dt className="text-slate-600">Product ID</dt><dd>{product.id}</dd>
                </dl>
              </div>
            </section>
          </div>
          <ProductReviews productId={product.id} />
          {related.length > 0 && (
            <section aria-labelledby="related-heading" className="mt-10 border-t border-slate-200 pt-6">
              <h2 id="related-heading" className="mb-4 text-xl font-semibold">Similar products</h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
                {related.map((item) => (
                  <ProductCard key={item.id} section="related" product={item} onAddToCart={addToCart}
                    quantity={cart.find(({ product: entry }) => entry.id === item.id)?.quantity ?? 0}
                    onUpdateQuantity={updateQuantity} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
