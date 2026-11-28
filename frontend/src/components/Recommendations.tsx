import { useEffect, useState } from "react";
import { useCart } from "../context/CartContext";
import { getRecommendations, type RecommendationResult } from "../services/productService";
import ProductCard from "./ProductCard";

export default function Recommendations() {
  const { cart, addToCart, updateQuantity } = useCart();
  const [result, setResult] = useState<RecommendationResult>();

  useEffect(() => {
    const controller = new AbortController();
    getRecommendations(controller.signal)
      .then((recommendations) => {
        if (!controller.signal.aborted) setResult(recommendations);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult(undefined);
      });
    return () => controller.abort();
  }, []);

  if (!result?.products.length) return null;

  return (
    <section aria-labelledby="recommendations-heading" className="mb-6">
      <h2 id="recommendations-heading" className="scroll-mt-4 text-xl font-bold text-slate-950 sm:text-2xl">
        {result.personalized ? "Recommended for you" : "Top-rated picks"}
      </h2>
      {result.personalized && <p className="mt-1 text-slate-600">Based on your browsing, cart activity, and orders.</p>}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:max-w-5xl">
        {result.products.map((product) => (
          <ProductCard
            key={product.id}
            section="recommended"
            product={product}
            onAddToCart={addToCart}
            quantity={cart.find((item) => item.product.id === product.id)?.quantity ?? 0}
            onUpdateQuantity={updateQuantity}
          />
        ))}
      </div>
    </section>
  );
}
