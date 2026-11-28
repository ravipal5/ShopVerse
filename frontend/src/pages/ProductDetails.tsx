
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getProductById } from "../services/productService";
import type { Product } from "../services/productService";

function ProductDetails() {
  const { productId } = useParams();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadProduct() {
      try {
        setLoading(true);
        setError("");

        if (!productId || !/^\d+$/.test(productId)) {
  setError("Invalid product ID.");
  return;
}

const selectedProduct = await getProductById(Number(productId));
setProduct(selectedProduct);
      } catch {
        setError("Unable to load product details.");
      } finally {
        setLoading(false);
      }
    }

    loadProduct();
  }, [productId]);

  if (loading) {
    return <p className="p-8 text-slate-600">Loading product...</p>;
  }

  if (error || !product) {
    return (
      <main className="mx-auto max-w-7xl px-6 py-12">
        <p className="text-red-600">{error || "Product not found."}</p>
        <Link to="/" className="mt-4 inline-block text-blue-900 underline">
          Back to ShopVerse
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-12">
      <Link to="/" className="text-blue-900 hover:underline">
        ← Back to ShopVerse
      </Link>

      <div className="mt-8 grid gap-10 md:grid-cols-2">
        <img
          src={product.image}
          alt={product.name}
          className="h-96 w-full rounded-2xl bg-white object-cover"
        />

        <section>
          <p className="text-sm text-slate-500">{product.category}</p>

          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            {product.name}
          </h1>

          <p className="mt-4 text-amber-600">
            ★ {product.rating} / 5
          </p>

          <div className="mt-5 flex items-center gap-3">
            <span className="text-3xl font-bold text-blue-950">
              ₹{product.price.toLocaleString("en-IN")}
            </span>

            {product.originalPrice != null && (
              <span className="text-lg text-slate-400 line-through">
                ₹{product.originalPrice.toLocaleString("en-IN")}
              </span>
            )}
          </div>

          <p className="mt-6 text-slate-600">
            Discover this product at ShopVerse. More product information
            will be added as the catalog grows.
          </p>
        </section>
      </div>
    </main>
  );
}

export default ProductDetails;
