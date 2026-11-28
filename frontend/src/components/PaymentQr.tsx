import { useEffect, useState } from "react";

export default function PaymentQr({ url, demo = false }: { url: string; demo?: boolean }) {
  const [visible, setVisible] = useState(demo);
  const [image, setImage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible || image) return;
    let active = true;
    import("qrcode").then(({ toDataURL }) => toDataURL(url, { width: 220, margin: 4 }))
      .then((src) => { if (active) setImage(src); })
      .catch(() => { if (active) setError("The QR code could not be generated. Use the checkout link instead."); });
    return () => { active = false; };
  }, [url, visible, image]);

  function toggleQr() {
    setError("");
    setVisible(!visible);
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={toggleQr} aria-expanded={visible}
        className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-blue-900">
        {visible ? "Hide checkout QR" : "Show checkout QR"}
      </button>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {visible && !image && !error && <p role="status">Preparing QR…</p>}
      {visible && image && (
        <div className="w-fit rounded-lg border border-slate-200 p-3">
          <img src={image} width={220} height={220} alt={demo ? "QR code for demo payment approval" : "QR code for this order’s Razorpay test checkout"} />
          <p className="max-w-60 text-sm text-slate-600">{demo
            ? "Scan with your phone to approve or cancel the demo payment."
            : "Scan with your camera to open the Razorpay test checkout."}</p>
        </div>
      )}
    </div>
  );
}
