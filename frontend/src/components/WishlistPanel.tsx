import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import ProductCard from "./ProductCard";

export default function WishlistPanel() {
  const { products, loading } = useWishlist();
  const { cart, addToCart, updateQuantity } = useCart();
  if (loading) return <p role="status">Loading your wishlist…</p>;
  if (!products.length) return <div className="space-y-3">
    <p>Your wishlist is empty.</p>
    <Link to="/" className="inline-block font-semibold text-blue-900 underline">Browse products</Link>
  </div>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {products.map((product) => <ProductCard key={product.id} product={product} section="wishlist"
        quantity={cart.find((item) => item.product.id === product.id)?.quantity ?? 0}
        onAddToCart={addToCart} onUpdateQuantity={updateQuantity} />)}
    </div>
  );
}
