import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { formatOrderPrice } from "../services/orderService";

type Payment = { status: string; totalAmount: number };
type Decision = "APPROVE" | "CANCEL";

async function readPayment(
  token: string,
  signal?: AbortSignal,
  decision?: Decision,
): Promise<Payment> {
  const response = await fetch("/api/qr-payment", {
    method: decision ? "POST" : "GET",
    headers: { "X-Checkout-Token": token, ...(decision && { "Content-Type": "application/json" }) },
    body: decision ? JSON.stringify({ decision }) : undefined,
    cache: "no-store",
    credentials: "omit",
    signal,
  });
  if (response.status === 404) throw new Error("This demo payment link is unavailable.");
  if (!response.ok) throw new Error("Unable to check the demo payment. Please try again.");
  return response.json();
}

export default function QrApprovalPage() {
  const token = useLocation().hash.slice(1);
  return <QrApproval key={token} token={token} />;
}

function QrApproval({ token }: { token: string }) {
  const valid = /^[0-9a-f]{64}$/.test(token);
  const [payment, setPayment] = useState<Payment>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    readPayment(token, controller.signal)
      .then(setPayment)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [token, valid]);

  async function decide(decision: Decision) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      setPayment(await readPayment(token, undefined, decision));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update the demo payment.");
    } finally {
      setBusy(false);
    }
  }

  const pending = payment?.status === "PENDING_PAYMENT";
  return (
    <main className="mx-auto max-w-md space-y-4 px-5 py-10">
      <h1 className="text-2xl font-bold text-blue-950">ShopVerse demo payment</h1>
      <p className="text-slate-600">No money will be charged.</p>
      {!valid && <p role="alert">This demo payment link is unavailable.</p>}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      {valid && !payment && !error && <p role="status">Loading payment…</p>}
      {payment && (
        <div className="text-xl font-semibold">{formatOrderPrice(payment.totalAmount)}</div>
      )}
      {pending && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide("APPROVE")}
            className="min-h-11 rounded-lg bg-blue-900 px-3 font-semibold text-white disabled:opacity-50"
          >
            Approve
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide("CANCEL")}
            className="min-h-11 rounded-lg border border-red-300 px-3 font-semibold text-red-800 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      )}
      {payment && !pending && (
        <p role="status">
          {payment.status === "CANCELLED"
            ? "Order cancelled or payment link expired."
            : "Demo payment approved. Order confirmed."}
        </p>
      )}
    </main>
  );
}
