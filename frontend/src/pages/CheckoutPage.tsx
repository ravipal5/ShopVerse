import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import {
  getAccountData,
  getOrderData,
  isSimulatedPayment,
  paymentMethodLabels,
  updateAccountData,
  type PaymentMethod,
  type SavedAddress,
} from "../services/orderService";
import { lookupPostalLocation } from "../services/postalLookup";
import { reportRequestFailure } from "../services/errorTracking";
import PaymentDemoFields, { type DemoCardHandle } from "../components/PaymentDemoFields";
import Icon from "../components/Icon";

const cashOnDeliveryLimitInPaise = 3_000_000;
const demoMethods = ["CARD_SIMULATION", "UPI_SIMULATION", "QR_SIMULATION"] as const;

function CheckoutPage() {
  const { availableForCheckout, pendingOrderId, cartLoading, cartUnavailable, refreshCart } =
    useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const buyId = search.get("buy");
  const checkoutItems =
    buyId == null
      ? availableForCheckout
      : availableForCheckout
          .filter((item) => String(item.product.id) === buyId)
          .map((item) => ({ ...item, quantity: 1, unitIds: item.unitIds.slice(0, 1) }));

  const [fullName, setFullName] = useState(user?.fullName.slice(0, 100) ?? "");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setState] = useState("");
  const [saveAddress, setSaveAddress] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number>();
  const [postalRequest, setPostalRequest] = useState<{ pin: string }>();
  const [postalMessage, setPostalMessage] = useState("");
  const [postalFailed, setPostalFailed] = useState(false);
  const [addressLoadFailed, setAddressLoadFailed] = useState(false);
  const [addressLoadAttempt, setAddressLoadAttempt] = useState(0);
  const [addressError, setAddressError] = useState("");
  const [addressNotice, setAddressNotice] = useState("");
  const [pendingDefaultId, setPendingDefaultId] = useState<number>();
  const [addressFormHidden, setAddressFormHidden] = useState(false);
  const [simulationEnabled, setSimulationEnabled] = useState(false);
  const [razorpayTestEnabled, setRazorpayTestEnabled] = useState(false);
  const [paymentLoadError, setPaymentLoadError] = useState("");
  const [paymentLoadAttempt, setPaymentLoadAttempt] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH_ON_DELIVERY");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const paymentChanged = useRef(false);
  const deliveryEdited = useRef(false);
  const previousSavedAddress = useRef<number | undefined>(undefined);
  const demoCardRef = useRef<DemoCardHandle>(null);

  const requestPostalLookup = useCallback((pin: string) => {
    const valid = /^[0-9]{6}$/.test(pin);
    setPostalFailed(false);
    setPostalRequest(valid ? { pin } : undefined);
    setPostalMessage(valid ? "Looking up city and state…" : "");
  }, []);

  const fillAddress = useCallback(
    (saved: SavedAddress) => {
      setSelectedAddressId(saved.id);
      previousSavedAddress.current = saved.id;
      setAddressFormHidden(false);
      setFullName(saved.name);
      setAddress(saved.address);
      setCity(saved.city);
      setPincode(saved.pincode);
      setPhone(saved.phone ?? "");
      setState(saved.state ?? "");
      setSaveAddress(false);
      requestPostalLookup(!saved.city || !saved.state ? saved.pincode : "");
    },
    [requestPostalLookup],
  );

  useEffect(() => {
    const controller = new AbortController();
    getOrderData<SavedAddress[]>("/saved-addresses", controller.signal)
      .then((entries) => {
        if (controller.signal.aborted) return;
        setSavedAddresses(entries);
        const initialAddress = entries.find((entry) => entry.defaultAddress) ?? entries[0];
        if (initialAddress && !deliveryEdited.current) fillAddress(initialAddress);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAddressLoadFailed(true);
      });
    return () => controller.abort();
  }, [addressLoadAttempt, fillAddress]);

  useEffect(() => {
    const controller = new AbortController();
    getOrderData<{ simulationEnabled: boolean; razorpayTestEnabled: boolean }>(
      "/payment-options",
      controller.signal,
    )
      .then((options) => {
        if (controller.signal.aborted) return;
        setSimulationEnabled(options.simulationEnabled);
        setRazorpayTestEnabled(options.razorpayTestEnabled);
        if (options.razorpayTestEnabled) {
          return getAccountData<{ preferredPaymentMethod: PaymentMethod }>("", controller.signal)
            .then((profile) => {
              if (
                !controller.signal.aborted &&
                !paymentChanged.current &&
                profile.preferredPaymentMethod === "RAZORPAY_TEST"
              ) {
                setPaymentMethod("RAZORPAY_TEST");
              }
            })
            .catch(() => {
              if (!controller.signal.aborted)
                setPaymentLoadError(
                  "Could not load your preferred payment method. You can choose one below.",
                );
            });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setPaymentLoadError(
            "Could not load online payment options. Retry to check which methods are available.",
          );
      });
    return () => controller.abort();
  }, [paymentLoadAttempt]);

  useEffect(() => {
    if (!postalRequest) return;
    const controller = new AbortController();
    lookupPostalLocation(postalRequest.pin, controller.signal)
      .then((location) => {
        if (controller.signal.aborted) return;
        if (!location) {
          setPostalMessage("PIN code not found. Check the number or enter your city and state.");
          return;
        }
        setCity((current) => current || location.city);
        setState((current) => current || location.state);
        setPostalMessage("City and state suggested from postal records. Edit them if needed.");
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPostalMessage(
            "PIN lookup is unavailable. Enter your city and state, or retry the lookup.",
          );
          setPostalFailed(true);
        }
      });
    return () => controller.abort();
  }, [postalRequest]);

  function choosePayment(method: PaymentMethod) {
    paymentChanged.current = true;
    setPaymentMethod(method);
  }

  function changePincode(value: string) {
    const pin = value.replace(/[^0-9]/g, "").slice(0, 6);
    if (pin === pincode) return;
    setSelectedAddressId(undefined);
    setPincode(pin);
    setCity("");
    setState("");
    requestPostalLookup(pin);
  }

  function startNewAddress() {
    deliveryEdited.current = true;
    setSelectedAddressId(undefined);
    setAddressFormHidden(false);
    setFullName(user?.fullName.slice(0, 100) ?? "");
    setAddress("");
    setCity("");
    setPincode("");
    setPhone(savedAddresses.find((entry) => entry.defaultAddress)?.phone ?? "");
    setState("");
    setSaveAddress(false);
    requestPostalLookup("");
    requestAnimationFrame(() => document.getElementById("address")?.focus());
  }

  function hideAddressForm() {
    deliveryEdited.current = true;
    const saved =
      savedAddresses.find((entry) => entry.id === previousSavedAddress.current) ??
      savedAddresses.find((entry) => entry.defaultAddress);
    if (saved) fillAddress(saved);
    else setSelectedAddressId(undefined);
    setAddressFormHidden(true);
  }

  async function makeDefault(id: number) {
    if (pendingDefaultId != null) return;
    setPendingDefaultId(id);
    setAddressError("");
    setAddressNotice("");
    try {
      const updated = await updateAccountData<SavedAddress[]>(
        `/api/account/addresses/${id}/default`,
        "PUT",
      );
      setSavedAddresses(updated);
      setAddressNotice("Default delivery address updated.");
    } catch (cause) {
      setAddressError(
        cause instanceof Error ? cause.message : "Unable to update the default address.",
      );
    } finally {
      setPendingDefaultId(undefined);
    }
  }

  const totalInPaise = checkoutItems.reduce(
    (total, item) => total + Math.round(item.product.price * 100) * item.quantity,
    0,
  );
  const cartTotal = totalInPaise / 100;
  const cashOnDeliveryAvailable = totalInPaise <= cashOnDeliveryLimitInPaise;
  const selectedPayment =
    paymentMethod === "CASH_ON_DELIVERY" && !cashOnDeliveryAvailable ? undefined : paymentMethod;
  const addressComplete = Boolean(
    fullName.trim() &&
    address.trim() &&
    city.trim() &&
    state.trim() &&
    /^[0-9]{6}$/.test(pincode) &&
    /^\+?[0-9]{10,15}$/.test(phone),
  );
  const showAddressFields = !addressFormHidden && (selectedAddressId == null || !addressComplete);
  const deliveryAvailable = showAddressFields || (selectedAddressId != null && addressComplete);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !selectedPayment || !deliveryAvailable) return;
    const demoCard = selectedPayment === "CARD_SIMULATION" ? demoCardRef.current : undefined;
    if (demoCard && !demoCard.validateExpiry()) return;

    setIsSubmitting(true);
    setError("");
    try {
      const payload = {
        fullName: fullName.trim(),
        address: address.trim(),
        city: city.trim(),
        pincode,
        phone: phone.trim(),
        state: state.trim(),
        saveAddress,
        paymentMethod: selectedPayment,
        items: checkoutItems.map(({ product, quantity, unitIds }) => ({
          productId: product.id,
          quantity,
          cartUnitIds: unitIds,
        })),
      };
      const serialized = JSON.stringify(payload);
      if (attempt.current?.payload !== serialized) {
        attempt.current = { payload: serialized, id: crypto.randomUUID() };
      }

      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";
      const csrf = await fetch(`${baseUrl}/api/auth/csrf`, { credentials: "include" });
      if (csrf.status >= 500) reportRequestFailure("checkout", csrf.status);
      if (!csrf.ok) throw new Error("Unable to initialize checkout. Please retry.");
      const { token } = await csrf.json();
      const response = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token },
        body: JSON.stringify({ ...payload, requestId: attempt.current.id }),
      });
      if (response.status >= 500) reportRequestFailure("checkout", response.status);
      if (response.status === 409) {
        const problem = await response.json().catch(() => null);
        throw new Error(
          problem?.detail ??
            "Stock is unavailable or has changed. Check the quantities in your cart.",
        );
      }
      if (response.status === 400) {
        const problem = await response.json().catch(() => null);
        throw new Error(problem?.detail ?? "Check your delivery details and cart quantities.");
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error(
          "Unable to authorize checkout. Please sign in again if your session has expired.",
        );
      }
      if (!response.ok) throw new Error("Unable to place the order. Please retry.");
      const receipt: { id: number } = await response.json();
      demoCard?.save();
      await refreshCart();
      navigate(`/orders/${receipt.id}`, { replace: true });
    } catch (cause) {
      if (cause instanceof TypeError) reportRequestFailure("checkout");
      setError(
        cause instanceof TypeError
          ? "We couldn’t confirm your order. Check your connection and choose Retry order to check the same submission."
          : cause instanceof Error
            ? cause.message
            : "Unable to place the order. Please retry.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (cartLoading || cartUnavailable) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-12">
        <p role="status">
          {cartLoading ? "Loading your saved cart…" : "Your saved cart is temporarily unavailable."}
        </p>
        {cartUnavailable && (
          <Link to="/cart" className="mt-4 inline-block font-semibold text-blue-900 underline">
            Back to cart
          </Link>
        )}
      </main>
    );
  }

  if (checkoutItems.length === 0) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-12">
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-bold text-blue-950">
            {pendingOrderId != null
              ? "Payment pending"
              : buyId == null
                ? "Your cart is empty"
                : "This item is no longer in your cart"}
          </h1>
          <p className="mt-3 text-slate-600">
            {pendingOrderId != null
              ? "Your items are still in the cart while payment is pending."
              : "Add products before proceeding to checkout."}
          </p>
          <Link
            to={pendingOrderId != null ? `/orders/${pendingOrderId}` : "/"}
            className="mt-6 inline-block rounded-lg bg-blue-900 px-6 py-3 font-medium text-white hover:bg-blue-800"
          >
            {pendingOrderId != null ? "View pending order" : "Continue Shopping"}
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-6 py-10">
      <Link
        to="/cart"
        className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-blue-900 hover:bg-slate-50"
      >
        <Icon name="previous" className="size-4" /> Back to cart
      </Link>
      <h1 className="mb-8 text-3xl font-bold text-blue-950">Checkout</h1>

      <form onSubmit={handleSubmit} className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-5 text-xl font-bold text-slate-900">1. Delivery Address</h2>

            <div
              className="space-y-4"
              onChangeCapture={(event) => {
                deliveryEdited.current = true;
                const field = event.target;
                if (
                  field instanceof HTMLTextAreaElement ||
                  (field instanceof HTMLInputElement &&
                    field.type !== "radio" &&
                    field.type !== "checkbox")
                )
                  setSelectedAddressId(undefined);
              }}
            >
              {addressError && (
                <p role="alert" className="text-sm text-red-700">
                  {addressError}
                </p>
              )}
              {addressLoadFailed && (
                <p role="alert" className="text-sm text-red-700">
                  Could not load your saved addresses. You can enter an address below.{" "}
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => {
                      setAddressLoadFailed(false);
                      setAddressLoadAttempt((attempt) => attempt + 1);
                    }}
                  >
                    Retry saved addresses
                  </button>
                </p>
              )}
              {addressNotice && (
                <p role="status" className="text-sm text-emerald-800">
                  {addressNotice}
                </p>
              )}
              {savedAddresses.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="mb-2 font-medium">Saved addresses</legend>
                  {savedAddresses.map((saved) => (
                    <div
                      key={saved.id}
                      className="rounded-lg border border-slate-200 px-4 py-3 has-checked:border-blue-700 has-checked:bg-blue-50"
                    >
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="radio"
                          name="deliveryAddress"
                          checked={selectedAddressId === saved.id}
                          onChange={() => fillAddress(saved)}
                          className="mt-1 accent-blue-900"
                        />
                        <span className="min-w-0 break-words text-sm">
                          <span className="block font-semibold">
                            {saved.name}
                            {saved.defaultAddress && " · Default"}
                          </span>
                          <span className="block">
                            {[saved.address, saved.city, saved.state, saved.pincode]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                          <span className="mt-1 block text-slate-600">
                            {saved.phone ? `Phone: ${saved.phone}` : "No phone number saved"}
                          </span>
                        </span>
                      </label>
                      {!saved.defaultAddress && (
                        <button
                          type="button"
                          onClick={() => void makeDefault(saved.id)}
                          disabled={pendingDefaultId != null}
                          className="ml-6 mt-1 min-h-10 text-sm font-medium text-blue-900 underline disabled:opacity-50"
                        >
                          {pendingDefaultId === saved.id ? "Updating default…" : "Set as default"}
                        </button>
                      )}
                    </div>
                  ))}
                </fieldset>
              )}
              <button
                type="button"
                onClick={startNewAddress}
                className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-blue-900 hover:bg-slate-50"
              >
                + New address
              </button>
              {showAddressFields && (
                <button
                  type="button"
                  onClick={hideAddressForm}
                  className="ml-2 min-h-11 rounded-lg px-3 text-sm font-semibold text-blue-900 underline"
                >
                  Hide address form
                </button>
              )}
              {!deliveryAvailable && (
                <p className="text-sm text-slate-600">
                  Select a complete saved address or add a new address to continue.
                </p>
              )}
              <fieldset
                hidden={!showAddressFields}
                disabled={!showAddressFields}
                className="space-y-4"
              >
                <div>
                  <label htmlFor="fullName" className="mb-1 block font-medium">
                    Full Name
                  </label>
                  <input
                    id="fullName"
                    maxLength={100}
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
                    maxLength={saveAddress ? 200 : 300}
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    required
                    rows={3}
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                    placeholder="House number, street, locality"
                  />
                </div>

                <div>
                  <label htmlFor="pincode" className="mb-1 block font-medium">
                    PIN Code
                  </label>
                  <input
                    id="pincode"
                    value={pincode}
                    onChange={(event) => changePincode(event.target.value)}
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    inputMode="numeric"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                    placeholder="6-digit PIN code"
                  />
                </div>
                {postalMessage && (
                  <p role="status" className="text-sm text-slate-600">
                    {postalMessage}{" "}
                    {postalFailed && (
                      <button
                        type="button"
                        className="font-semibold underline"
                        onClick={() => requestPostalLookup(pincode)}
                      >
                        Retry PIN lookup
                      </button>
                    )}
                  </p>
                )}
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

                  <label className="block font-medium">
                    State
                    <input
                      required
                      maxLength={100}
                      value={state}
                      onChange={(event) => setState(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3"
                    />
                  </label>
                </div>
                <label className="block font-medium">
                  Phone
                  <input
                    required
                    type="tel"
                    pattern="[+]?[0-9]{10,15}"
                    maxLength={16}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={saveAddress}
                    onChange={(event) => setSaveAddress(event.target.checked)}
                  />
                  Save this address for future orders
                </label>
              </fieldset>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-5 text-xl font-bold text-slate-900">2. Payment Method</h2>

            {paymentLoadError && (
              <p role="alert" className="mb-3 text-sm text-red-700">
                {paymentLoadError}{" "}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => {
                    setPaymentLoadError("");
                    setPaymentLoadAttempt((attempt) => attempt + 1);
                  }}
                >
                  Retry payment options
                </button>
              </p>
            )}
            <fieldset className="space-y-3">
              <label
                className={`flex items-center gap-2 ${cashOnDeliveryAvailable ? "" : "text-slate-400"}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  disabled={!cashOnDeliveryAvailable}
                  checked={selectedPayment === "CASH_ON_DELIVERY"}
                  onChange={() => choosePayment("CASH_ON_DELIVERY")}
                />
                Cash on delivery
              </label>
              {!cashOnDeliveryAvailable && (
                <p className="text-sm text-slate-600">
                  Cash on delivery is available for orders up to ₹30,000.
                  {!simulationEnabled &&
                    !razorpayTestEnabled &&
                    !paymentLoadError &&
                    " Online payment is unavailable right now."}
                </p>
              )}
              {razorpayTestEnabled && (
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={selectedPayment === "RAZORPAY_TEST"}
                    onChange={() => choosePayment("RAZORPAY_TEST")}
                  />
                  Razorpay Test Mode · Card, UPI, or scan checkout QR
                </label>
              )}
              {simulationEnabled &&
                demoMethods.map((method) => (
                  <label key={method} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={selectedPayment === method}
                      onChange={() => choosePayment(method)}
                    />
                    {paymentMethodLabels[method]}
                  </label>
                ))}
              {(simulationEnabled || razorpayTestEnabled) && (
                <p className="text-sm text-slate-600">
                  Test and demo payments do not charge money.
                </p>
              )}
            </fieldset>
            <div className="mt-4 empty:hidden">
              <PaymentDemoFields
                key={selectedPayment}
                method={selectedPayment}
                userId={user?.id}
                cardRef={demoCardRef}
              />
            </div>
          </section>
        </div>

        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">3. Order Summary</h2>

          <div className="mt-5 space-y-4">
            {checkoutItems.map((item) => (
              <div key={item.product.id} className="flex justify-between gap-4 text-sm">
                <span className="text-slate-600">
                  {item.product.name} × {item.quantity}
                </span>
                <span className="font-medium">
                  ₹{(item.product.price * item.quantity).toLocaleString("en-IN")}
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
            disabled={isSubmitting || !selectedPayment || !deliveryAvailable}
            className="mt-6 w-full rounded-lg bg-blue-900 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {isSubmitting
              ? "Placing order..."
              : !selectedPayment
                ? "Select a payment method"
                : error
                  ? "Retry order"
                  : selectedPayment === "QR_SIMULATION"
                    ? "Generate payment QR"
                    : isSimulatedPayment(selectedPayment)
                      ? "Simulate payment and place order"
                      : selectedPayment === "RAZORPAY_TEST"
                        ? "Continue to test payment"
                        : "Place Order"}
          </button>

          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </aside>
      </form>
    </main>
  );
}

export default CheckoutPage;
