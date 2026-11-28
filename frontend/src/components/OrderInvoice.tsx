import { useCallback, useState, type ReactNode } from "react";
import { createInvoicePdf, invoiceNumber } from "../services/invoicePdf";
import type { OrderDetails } from "../services/orderService";

const buttonClass = "min-h-11 rounded-lg border border-slate-300 px-1 text-sm font-semibold disabled:opacity-50 sm:px-4";

export default function OrderInvoice({ order, available, cancelButton, children }: {
  order: OrderDetails;
  available: boolean;
  cancelButton: ReactNode;
  children: ReactNode;
}) {
  const [preview, setPreview] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attachPreview = useCallback((frame: HTMLIFrameElement | null) => {
    if (!frame || !preview) return;
    const url = URL.createObjectURL(preview);
    frame.src = url;
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  async function openInvoice(action: "view" | "download") {
    setBusy(true);
    setError("");
    try {
      const pdf = preview ?? await createInvoicePdf(order);
      if (action === "view") {
        setPreview(pdf);
        return;
      }
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${invoiceNumber(order.id)}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError("Unable to prepare the invoice PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="order-actions-heading" className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-5">
      <h2 id="order-actions-heading" className="text-lg font-semibold">Order actions</h2>
      <div className="grid grid-cols-3 gap-2 sm:flex">
        <button type="button" className={buttonClass} disabled={busy || !available} aria-expanded={Boolean(preview && available)}
          onClick={() => preview ? setPreview(undefined) : void openInvoice("view")}>
          {preview && available ? "Close preview" : "View invoice"}
        </button>
        <button type="button" className={buttonClass} disabled={busy || !available} onClick={() => void openInvoice("download")}>
          Download PDF
        </button>
        {cancelButton}
      </div>
      {children}
      {!available && <p className="text-sm text-slate-600">Invoice PDF access is unavailable for this order status.</p>}
      {busy && <p role="status" className="text-sm text-slate-600">Preparing invoice PDF…</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {available && preview && <iframe ref={attachPreview} title={`Invoice ${invoiceNumber(order.id)} PDF`}
        className="h-[65vh] min-h-72 w-full rounded-lg border border-slate-200" />}
    </section>
  );
}
