
import type { Product } from "../services/productService";
import { Link } from "react-router-dom";

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void;
  quantity: number;
  onUpdateQuantity: (productId: number, change: number) => void;
}

function ProductCard({
  product,
  onAddToCart,
  quantity,
  onUpdateQuantity,
}: ProductCardProps) {
  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <img
        src={product.image}
        alt={product.name}
        className="h-48 w-full object-cover"
      />

      <div className="p-4">
        <p className="text-sm text-slate-500">{product.category}</p>

        <h3 className="mt-1 text-lg font-semibold text-slate-900">
          {product.name}
        </h3>

        <p className="mt-2 text-sm text-amber-600">
          ★ {product.rating} / 5
        </p>

        <div className="mt-3 flex items-center gap-2">
          <span className="text-xl font-bold text-blue-900">
            ₹{product.price.toLocaleString("en-IN")}
          </span>

          <span className="text-sm text-slate-400 line-through">
            ₹{product.originalPrice.toLocaleString("en-IN")}
          </span>
        </div>

        {quantity === 0 ? (
          <button
            type="button"
            onClick={() => onAddToCart(product)}
            className="mt-4 w-full rounded-lg bg-blue-900 px-4 py-2 font-medium text-white transition hover:bg-blue-800"
          >
            Add to Cart
          </button>
        ) : (
          <div className="mt-4 flex w-full items-center justify-between rounded-lg border border-blue-900 px-3 py-1.5">
            <button
              type="button"
              onClick={() => onUpdateQuantity(product.id, -1)}
              className="rounded px-3 py-1 font-bold text-blue-900 hover:bg-blue-50"
              aria-label={`Decrease ${product.name} quantity`}
            >
              −
            </button>

            <span className="font-semibold text-blue-900">
              {quantity}
            </span>

            <button
              type="button"
              onClick={() => onUpdateQuantity(product.id, 1)}
              className="rounded px-3 py-1 font-bold text-blue-900 hover:bg-blue-50"
              aria-label={`Increase ${product.name} quantity`}
            >
              +
            </button>
          </div>
        )}

        <Link
          to={`/products/${product.id}`}
          className="mt-2 block w-full rounded-lg border border-blue-900 px-4 py-2 text-center font-medium text-blue-900 hover:bg-blue-50"
        >
          View Details
        </Link>
      </div>
    </article>
  );
}

export default ProductCard;
