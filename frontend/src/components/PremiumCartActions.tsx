import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import type { Product } from "../services/productService";
import Icon from "./Icon";

export default function PremiumCartActions({ product }: { product: Product }) {
  const { removeFromCart } = useCart();
  return (
    <div className="flex min-w-0 flex-wrap items-stretch gap-1.5">
      <Link to="/cart" aria-label={`Go to cart with ${product.name}`} title="Go to cart"
        className="inline-flex min-h-11 min-w-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#17463a] px-2 text-xs font-semibold text-white hover:bg-[#113a30]">
        <Icon name="cart" className="size-4 shrink-0" />
        <span className="hidden sm:inline">Go to cart</span>
      </Link>
      <button type="button" onClick={() => removeFromCart(product.id)} aria-label={`Remove ${product.name} from cart`} title="Remove from cart"
        className="inline-flex min-h-11 min-w-10 items-center justify-center gap-1 rounded-lg border border-red-200 px-2 text-xs font-semibold text-red-800 hover:bg-red-50">
        <Icon name="trash" className="size-4 shrink-0" />
        <span className="hidden xl:inline">Remove</span>
      </button>
    </div>
  );
}
