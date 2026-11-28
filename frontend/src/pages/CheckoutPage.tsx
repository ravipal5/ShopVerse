
import { Link } from "react-router-dom";
import { useRef, useState } from "react";
import { useCart } from "../context/CartContext";

function CheckoutPage() {
  const { cart, clearCart } = useCart();

  const [fullName, setFullName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ id: number; totalAmount: number }>();
  const attempt = useRef<{ payload: string; id: string } | null>(null);

  const cartTotal = cart.reduce(
    (total, item) => total + item.product.price * item.quantity,
    0
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setError("");
    try {
      const payload = {
        fullName: fullName.trim(),
        address: address.trim(),
        city: city.trim(),
        pincode,
        items: cart.map(({ product, quantity }) => ({ productId: product.id, quantity })),
      };
      const serialized = JSON.stringify(payload);
      if (attempt.current?.payload !== serialized) {
        attempt.current = { payload: serialized, id: crypto.randomUUID() };
      }

      const baseUrl = import.meta.env.VITE_API_BASE_URL;
      const csrf = await fetch(`${baseUrl}/api/auth/csrf`, { credentials: "include" });
      if (!csrf.ok) throw new Error("Unable to initialize checkout. Please retry.");
      const { token } = await csrf.json();
      const response = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token },
        body: JSON.stringify({ ...payload, requestId: attempt.current.id }),
      });
      if (response.status === 409) {
        throw new Error("Stock is unavailable or has changed. Check the quantities in your cart.");
      }
      if (response.status === 400) {
        throw new Error("Check your delivery details and cart quantities. Each product allows 1 to 99 units.");
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error("Unable to authorize checkout. Please sign in again if your session has expired.");
      }
      if (!response.ok) throw new Error("Unable to place the order. Please retry.");
      setReceipt(await response.json());
      clearCart();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to place the order. Please retry.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-12">
        <h1 className="text-2xl font-bold text-blue-950">Order #{receipt.id} placed</h1>
        <p className="mt-3">Cash on delivery · ₹{receipt.totalAmount.toLocaleString("en-IN")}</p>
        <Link to="/" className="mt-6 inline-block font-medium text-blue-800">Continue Shopping</Link>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-12">
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-bold text-blue-950">
            Your cart is empty
          </h1>
          <p className="mt-3 text-slate-600">
            Add products before proceeding to checkout.
          </p>
          <Link
            to="/"
            className="mt-6 inline-block rounded-lg bg-blue-900 px-6 py-3 font-medium text-white hover:bg-blue-800"
          >
            Continue Shopping
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-6 py-10">
      <h1 className="mb-8 text-3xl font-bold text-blue-950">
        Checkout
      </h1>

      <form
        onSubmit={handleSubmit}
        className="grid gap-8 lg:grid-cols-3"
      >
        <div className="space-y-8 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-5 text-xl font-bold text-slate-900">
              1. Delivery Address
            </h2>

            <div className="space-y-4">
              <div>
                <label htmlFor="fullName" className="mb-1 block font-medium">
                  Full Name
                </label>
                <input
                  id="fullName"
                  maxLength={120}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  placeholder="Enter your full name"
                />
              </div>

              <div>
                <label htmlFor="address" className="mb-1 block font-medium">
                  Street Address
                </label>
                <textarea
                  id="address"
                  maxLength={300}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  required
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  placeholder="House number, street, locality"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="city" className="mb-1 block font-medium">
                    City
                  </label>
                  <input
                    id="city"
                    maxLength={100}
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                    placeholder="Enter city"
                  />
                </div>

                <div>
                  <label htmlFor="pincode" className="mb-1 block font-medium">
                    PIN Code
                  </label>
                  <input
                    id="pincode"
                    value={pincode}
                    onChange={(event) => setPincode(event.target.value)}
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    inputMode="numeric"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                    placeholder="6-digit PIN code"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-5 text-xl font-bold text-slate-900">
              2. Payment Method
            </h2>

            <p>Cash on delivery</p>
          </section>
        </div>

        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">
            3. Order Summary
          </h2>

          <div className="mt-5 space-y-4">
            {cart.map((item) => (
              <div
                key={item.product.id}
                className="flex justify-between gap-4 text-sm"
              >
                <span className="text-slate-600">
                  {item.product.name} × {item.quantity}
                </span>
                <span className="font-medium">
                  ₹{(
                    item.product.price * item.quantity
                  ).toLocaleString("en-IN")}
                </span>
              </div>
            ))}

            <div className="flex justify-between border-t pt-4">
              <span className="font-bold">Total</span>
              <span className="text-xl font-bold text-blue-900">
                ₹{cartTotal.toLocaleString("en-IN")}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 w-full rounded-lg bg-blue-900 px-4 py-3 font-semibold text-white hover:bg-blue-800"
          >
            {isSubmitting ? "Placing order..." : "Place Order"}
          </button>

          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        </aside>
      </form>
    </main>
  );
}

export default CheckoutPage;
