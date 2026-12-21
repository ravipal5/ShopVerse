import { Link } from "react-router-dom";
import Icon from "../components/Icon";
import { useCart } from "../context/CartContext";
import {
  isSingleUnitProduct,
  maxProductQuantity,
  productStockLabel,
} from "../services/productService";

function CartPage() {
  const { cart, pendingOrderId, cartLoading, cartUnavailable, updateQuantity, removeFromCart } =
    useCart();

  const cartTotal = cart.reduce((total, item) => total + item.product.price * item.quantity, 0);

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold text-blue-950">Your Shopping Cart</h1>

        <Link to="/" className="font-medium text-blue-900 hover:underline">
          Continue Shopping
        </Link>
      </div>

      {pendingOrderId != null && (
        <p className="mb-5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
          Items with payment pending stay in the cart.{" "}
          <Link to={`/orders/${pendingOrderId}`} className="font-semibold underline">
            View pending order
          </Link>
        </p>
      )}

      {cartLoading || cartUnavailable ? (
        <p role="status">
          {cartLoading ? "Loading your saved cart…" : "Your saved cart is temporarily unavailable."}
        </p>
      ) : cart.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <h2 className="text-xl font-semibold text-slate-900">Your cart is empty</h2>
          <p className="mt-2 text-slate-600">Add some products to get started.</p>
          <Link
            to="/"
            className="mt-6 inline-block rounded-lg bg-blue-900 px-6 py-3 font-medium text-white hover:bg-blue-800"
          >
            Browse Products
          </Link>
        </section>
      ) : (
        <div className="grid gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2">
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white px-5">
              {cart.map((item) => (
                <article key={item.product.id} className="flex flex-wrap items-center gap-4 py-5">
                  <Link
                    to={`/products/${item.product.id}`}
                    state={{ returnTo: "/cart" }}
                    aria-label={`View ${item.product.name} details`}
                    className="grid size-24 shrink-0 place-items-center rounded-lg bg-slate-50"
                  >
                    {item.product.image ? (
                      <img
                        src={item.product.image}
                        alt=""
                        className="size-full rounded-lg object-contain"
                      />
                    ) : (
                      <span className="text-xs text-slate-600">No photo</span>
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold text-slate-900">
                      <Link
                        to={`/products/${item.product.id}`}
                        state={{ returnTo: "/cart" }}
                        className="hover:underline"
                      >
                        {item.product.name}
                      </Link>
                    </h2>
                    <p className="mt-1 text-slate-600">
                      ₹{item.product.price.toLocaleString("en-IN")}
                    </p>

                    <div className="mt-3 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.product.id, -1)}
                        disabled={item.quantity <= 1}
                        className="rounded border px-3 py-1 disabled:opacity-40"
                        aria-label={`Decrease ${item.product.name} quantity`}
                      >
                        <Icon name="minus" className="size-4" />
                      </button>

                      <span>{item.quantity}</span>

                      <button
                        type="button"
                        onClick={() => updateQuantity(item.product.id, 1)}
                        disabled={item.quantity >= maxProductQuantity(item.product)}
                        className="rounded border px-3 py-1 disabled:opacity-40"
                        aria-label={`Increase ${item.product.name} quantity`}
                      >
                        <Icon name="plus" className="size-4" />
                      </button>
                    </div>
                    {productStockLabel(item.product.availableQuantity) && (
                      <p className="mt-1 text-xs text-amber-900">
                        {productStockLabel(item.product.availableQuantity)}
                      </p>
                    )}
                    {isSingleUnitProduct(item.product) && (
                      <p className="mt-1 text-xs text-slate-600">Limit one per order</p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="font-bold text-blue-950">
                      ₹{(item.product.price * item.quantity).toLocaleString("en-IN")}
                    </p>

                    <button
                      type="button"
                      onClick={() => removeFromCart(item.product.id)}
                      className="mt-3 text-sm text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-xl font-bold text-slate-900">Order Summary</h2>

            <div className="mt-5 flex justify-between gap-4">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-medium">₹{cartTotal.toLocaleString("en-IN")}</span>
            </div>

            <div className="mt-4 flex justify-between gap-4 border-t pt-4">
              <span className="font-bold">Total</span>
              <span className="text-xl font-bold text-blue-900">
                ₹{cartTotal.toLocaleString("en-IN")}
              </span>
            </div>

            <Link
              to="/checkout"
              className="mt-6 block w-full rounded-lg bg-blue-900 px-4 py-3 text-center font-semibold text-white hover:bg-blue-800"
            >
              Proceed to Checkout
            </Link>
            <Link
              to="/"
              className="mt-3 block w-full rounded-lg border border-slate-300 px-4 py-3 text-center font-semibold text-blue-900 hover:bg-slate-50"
            >
              Continue shopping
            </Link>
          </aside>
        </div>
      )}
    </main>
  );
}

export default CartPage;
