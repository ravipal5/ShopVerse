import { Link, useLocation } from "react-router-dom";
import { useCart } from "../context/CartContext";
import Icon from "./Icon";

export default function FloatingCart() {
  const { pathname } = useLocation();
  const { cart } = useCart();
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  if (!count || (pathname !== "/" && !pathname.startsWith("/products/"))) return null;

  return (
    <Link to="/cart" aria-label={`Go to cart, ${count} ${count === 1 ? "item" : "items"}`}
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-20 inline-flex min-h-12 -translate-x-1/2 items-center gap-2 rounded-full bg-[#12342b] px-4 text-sm font-semibold text-white shadow-lg ring-2 ring-white hover:bg-[#205548]">
      <Icon name="cart" />
      <span className="hidden sm:inline">Go to cart</span>
      <span className="rounded-full bg-white/20 px-2 py-0.5">{count}</span>
    </Link>
  );
}
