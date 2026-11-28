
import { Link } from "react-router-dom";
import { useState } from "react";
import { useCart } from "../context/CartContext";

function CheckoutPage() {
  const { cart } = useCart();

  const [fullName, setFullName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("upi");

  const cartTotal = cart.reduce(
    (total, item) => total + item.product.price * item.quantity,
    0
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    alert(
      "Checkout form validated! Order placement and payment are not implemented yet."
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

            <div className="space-y-4">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-4 hover:bg-slate-50">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="upi"
                  checked={paymentMethod === "upi"}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <span>UPI (Google Pay, PhonePe, Paytm)</span>
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-4 hover:bg-slate-50">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="card"
                  checked={paymentMethod === "card"}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <span>Credit / Debit Card</span>
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-4 hover:bg-slate-50">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="netbanking"
                  checked={paymentMethod === "netbanking"}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <span>Net Banking</span>
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-4 hover:bg-slate-50">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="cod"
                  checked={paymentMethod === "cod"}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <span>Cash on Delivery (COD)</span>
              </label>
            </div>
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
            className="mt-6 w-full rounded-lg bg-blue-900 px-4 py-3 font-semibold text-white hover:bg-blue-800"
          >
            Place Order
          </button>

          <p className="mt-3 text-xs text-slate-500">
            Demo checkout only. No payment is processed and no order is saved.
          </p>
        </aside>
      </form>
    </main>
  );
}

export default CheckoutPage;
