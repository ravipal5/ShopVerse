import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { formatOrderPrice, getOrderData, isSimulatedPayment, paymentMethodLabels, refreshOrderPayment,
  updateAccountData, type OrderDetails, type OrderSummary } from "../services/orderService";

import OrderInvoice from "../components/OrderInvoice";
import PaymentQr from "../components/PaymentQr";
import { invoiceNumber } from "../services/invoicePdf";

type OrderResult = { key: string; orders: OrderSummary[]; details?: OrderDetails; error?: string };

const reasons = {
  CHANGED_MY_MIND: "Changed my mind", WRONG_ITEM: "Ordered the wrong item",
  WRONG_ADDRESS: "Incorrect delivery address", DUPLICATE_ORDER: "Duplicate order", OTHER: "Other",
  PAYMENT_EXPIRED: "Payment link expired", PAYMENT_LINK_CANCELLED: "Payment link cancelled",
};
const customerReasons = ["CHANGED_MY_MIND", "WRONG_ITEM", "WRONG_ADDRESS", "DUPLICATE_ORDER", "OTHER"] as const;

export default function OrdersPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const key = orderId ?? "history";
  const [result, setResult] = useState<OrderResult>();
  const [paymentCheck, setPaymentCheck] = useState<{ key: string; loading: boolean; message?: string }>();
  const [cancelPrompt, setCancelPrompt] = useState<string>();
  const [cancelReason, setCancelReason] = useState<(typeof customerReasons)[number]>("CHANGED_MY_MIND");
  const [orderFilter, setOrderFilter] = useState("all");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (orderId) {
          const details = await getOrderData<OrderDetails>("/" + encodeURIComponent(orderId), controller.signal);
          if (!controller.signal.aborted) setResult({ key, orders: [], details });
        } else {
          const orders = await getOrderData<OrderSummary[]>("", controller.signal);
          if (!controller.signal.aborted) setResult({ key, orders });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key, orders: [], error: error instanceof Error ? error.message : "Unable to load orders." });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [key, orderId]);

  const current = result?.key === key ? result : undefined;
  const details = current?.details;
  const qrToken = details?.qrApprovalToken;
  const qrOrigin = import.meta.env.VITE_QR_APPROVAL_ORIGIN || window.location.origin;
  const demoQrUrl = qrToken ? new URL(`/qr-payment#${qrToken}`, qrOrigin).href : undefined;
  const checkingPayment = paymentCheck?.key === key && paymentCheck.loading;
  const filtered = current?.orders.filter((order) => orderFilter === "all" || order.status === orderFilter);

  useEffect(() => {
    if (!qrToken || !orderId) return;
    const controller = new AbortController();
    const interval = window.setInterval(() => {
      getOrderData<OrderDetails>("/" + encodeURIComponent(orderId), controller.signal).then((updated) => {
        if (!controller.signal.aborted && updated.status !== "PENDING_PAYMENT") {
          setResult((previous) => previous?.key === key ? { ...previous, details: updated } : previous);
        }
      }).catch(() => {});
    }, 2500);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [key, orderId, qrToken]);

  async function checkPayment(id: number) {
    setPaymentCheck({ key, loading: true });
    try {
      const updated = await refreshOrderPayment(id);
      setResult((previous) => previous?.key === key ? { ...previous, details: updated } : previous);
      setPaymentCheck({ key, loading: false, message: updated.status === "PENDING_PAYMENT"
        ? "Payment is still pending. Check again after completing the test payment." : undefined });
    } catch (error) {
      setPaymentCheck({ key, loading: false, message: error instanceof Error ? error.message : "Unable to verify payment." });
    }
  }

  async function cancel(id: number) {
    setPaymentCheck({ key, loading: true });
    try {
      const updated = await updateAccountData<OrderDetails>(`/api/orders/${id}/cancel`, "POST", { reason: cancelReason });
      setResult((previous) => previous?.key === key ? { ...previous, details: updated } : previous);
      setCancelPrompt(undefined);
      setPaymentCheck({ key, loading: false, message: "Order cancelled." });
    } catch (error) {
      setPaymentCheck({ key, loading: false, message: error instanceof Error ? error.message : "Unable to cancel the order." });
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-6 py-10">
      <nav className="flex flex-wrap gap-4 text-sm font-medium text-blue-800 print:hidden">
        <button type="button" className="inline-flex items-center gap-1 hover:underline"
          onClick={() => {
            if (window.history.state?.idx > 0) navigate(-1);
            else navigate(orderId ? "/orders" : "/", { replace: true });
          }}>
          <span aria-hidden="true">←</span> Back
        </button>
        <Link to="/">Continue shopping</Link>
        {orderId && <Link to="/orders">My orders</Link>}
      </nav>
      <h1 className="text-3xl font-bold text-blue-950">{orderId ? `Order #${orderId}` : "My orders"}</h1>
      {!current && <p role="status">Loading order information…</p>}
      {current?.error && <p role="alert" className="text-red-700">{current.error}</p>}
      {details && (
        <>
          <section className="space-y-2 rounded-xl border border-slate-200 p-5">
            <h2 className="text-xl font-semibold">Order summary</h2>
            <p>Invoice number: <span className="font-semibold">{invoiceNumber(details.id)}</span></p>
            <p>Status: {details.status.replaceAll("_", " ").toLowerCase()}</p>
            <p>Order date: {details.createdAt.slice(0, 10)}</p>
            <p>{paymentMethodLabels[details.paymentMethod]}
              {isSimulatedPayment(details.paymentMethod) && ". No money charged."}</p>
            {details.paymentUrl && (
              <div className="flex flex-wrap gap-3 print:hidden">
                <a href={details.paymentUrl} target="_blank" rel="noreferrer"
                  className="rounded-lg bg-blue-900 px-4 py-2 font-medium text-white">Open Razorpay test checkout</a>
                <button type="button" disabled={checkingPayment} onClick={() => void checkPayment(details.id)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-medium">
                  {checkingPayment ? "Checking payment…" : "Check payment status"}
                </button>
              </div>
            )}
            {details.paymentUrl && <PaymentQr key={details.paymentUrl} url={details.paymentUrl} />}
            {demoQrUrl && (
              <div className="space-y-2">
                <PaymentQr key={demoQrUrl} url={demoQrUrl} demo />
                <a className="inline-block text-sm font-semibold text-blue-900 underline" href={`/qr-payment#${qrToken}`}
                  target="_blank" rel="noreferrer">Open demo approval page</a>
                <p className="text-sm text-slate-600">This QR payment expires after 15 minutes.</p>
              </div>
            )}
            {paymentCheck?.key === key && paymentCheck.message && <p role="status">{paymentCheck.message}</p>}
            <p>Order email: {details.email}</p>
            <p className="font-bold">Total: {formatOrderPrice(details.totalAmount)}</p>
            {details.cancellationReason && <p>Cancellation reason: {reasons[details.cancellationReason as keyof typeof reasons] ?? details.cancellationReason}</p>}
          </section>
          <OrderInvoice key={details.id} order={details}
            available={!["CANCELLED", "PENDING_PAYMENT"].includes(details.status)}
            cancelButton={
              <button type="button" onClick={() => { setCancelPrompt(key); setCancelReason("CHANGED_MY_MIND"); }}
                disabled={!details.canCancel || checkingPayment}
                className="min-h-11 rounded-lg border border-red-300 px-1 text-sm font-semibold text-red-800 disabled:opacity-50 sm:px-4">
                Cancel order
              </button>
            }>
            {!details.canCancel && <p className="text-sm text-slate-600">
              {details.cancellationMessage ?? "This order cannot be cancelled."}
            </p>}
            {details.canCancel && cancelPrompt === key && (
              <form onSubmit={(event) => { event.preventDefault(); void cancel(details.id); }}
                className="space-y-3 rounded-xl border border-red-200 p-4">
                <p>This cancels the order and returns its items to available stock.</p>
                <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Reason for cancellation
                  <select value={cancelReason} onChange={(event) => setCancelReason(event.target.value as typeof cancelReason)}
                    className="min-h-11 rounded-lg border border-slate-300 px-2">
                    {customerReasons.map((reason) => <option key={reason} value={reason}>{reasons[reason]}</option>)}
                  </select>
                </label>
                <div className="flex flex-wrap gap-3">
                  <button type="submit" disabled={checkingPayment}
                    className="min-h-11 rounded-lg bg-red-800 px-4 text-sm font-semibold text-white disabled:opacity-50">
                    {checkingPayment ? "Cancelling…" : "Confirm cancellation"}
                  </button>
                  <button type="button" onClick={() => setCancelPrompt(undefined)} disabled={checkingPayment}
                    className="min-h-11 px-2 text-sm">Keep order</button>
                </div>
              </form>
            )}
          </OrderInvoice>
          <section className="space-y-2 rounded-xl border border-slate-200 p-5">
            <h2 className="text-xl font-semibold">Deliver to</h2>
            <p>{details.delivery.name}</p>
            <p>{[details.delivery.address, details.delivery.city, details.delivery.state, details.delivery.pincode]
              .filter(Boolean).join(", ")}</p>
            {details.delivery.phone && <p>{details.delivery.phone}</p>}
          </section>
          <section className="space-y-3 rounded-xl border border-slate-200 p-5">
            <h2 className="text-xl font-semibold">Items</h2>
            <ul className="divide-y divide-slate-200">
              {details.items.map((item, index) => (
                <li key={index} className="flex justify-between gap-4 py-3">
                  <span>{item.name} × {item.quantity} · {formatOrderPrice(item.unitPrice)} each</span>
                  <span>{formatOrderPrice(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {!orderId && current && !current.error && (
        current.orders.length === 0 ? <p>You have no orders yet.</p> : <>
          <label className="flex items-center gap-2 text-sm">Order status
            <select value={orderFilter} onChange={(event) => setOrderFilter(event.target.value)}
              className="min-h-11 rounded-lg border border-slate-300 px-2">
              <option value="all">All orders</option>
              {[...new Set(current.orders.map((order) => order.status))].map((status) =>
                <option key={status} value={status}>{status.replaceAll("_", " ").toLowerCase()}</option>)}
            </select>
          </label>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {filtered?.map((order) => (
              <li key={order.id}>
                <Link to={`/orders/${order.id}`} className="flex flex-wrap justify-between gap-3 p-5 hover:bg-slate-50">
                  <span className="font-semibold text-blue-800">Order #{order.id}</span>
                  <span>{order.createdAt.slice(0, 10)} · {order.status.replaceAll("_", " ").toLowerCase()}</span>
                  <span>{formatOrderPrice(order.totalAmount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
