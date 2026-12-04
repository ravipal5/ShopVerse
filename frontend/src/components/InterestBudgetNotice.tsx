import { useId, useState, type FormEvent } from "react";
import { formatOrderPrice, updateAccountData } from "../services/orderService";
import type { RecommendationInterest } from "../services/productService";

export default function InterestBudgetNotice({ interest, accountId, onSaved }: {
  interest: RecommendationInterest; accountId: number; onSaved: () => void;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { category, minimumPrice, budget } = interest;
  const range = minimumPrice != null && budget != null ? `${formatOrderPrice(minimumPrice)}–${formatOrderPrice(budget)}`
    : budget != null ? `Up to ${formatOrderPrice(budget)}` : `From ${formatOrderPrice(minimumPrice ?? 0)}`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const min = data.get("min");
    const max = data.get("max");
    const minimumPrice = min ? Number(min) : null;
    const budget = max ? Number(max) : null;
    if (minimumPrice != null && budget != null && minimumPrice > budget) {
      setError("Minimum price must be lower than or equal to maximum price.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await updateAccountData<void>("/api/recommendations/interests/budget", "PUT", {
        accountId, category, minimumPrice, budget,
      });
      setEditing(false);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your budget. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const field = "mt-1 block min-h-11 w-full rounded-lg border border-[#cbd9ce] bg-white px-3 text-sm";

  return <section aria-labelledby={`${id}-budget`} className="mt-6 rounded-2xl border border-[#dce6dc] bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id={`${id}-budget`} className="font-semibold text-[#12342b] sm:text-lg">No {category.toLowerCase()} in your price range</h2>
        <p className="mt-1 text-sm text-[#50625a]">Saved budget {range}</p>
      </div>
      {!editing && <button type="button" onClick={() => setEditing(true)}
        className="min-h-11 rounded-lg border border-[#cbd9ce] px-3 text-sm font-semibold text-[#17463a] hover:bg-[#f1f6ef]">Edit budget</button>}
    </div>
    {editing && <form onSubmit={save} className="mt-4 grid max-w-xl grid-cols-2 items-end gap-3">
      <label className="text-xs font-semibold text-[#12342b]">Minimum price (₹)
        <input autoFocus name="min" type="number" min="0" max="99999999.99" step="0.01"
          defaultValue={minimumPrice ?? ""} placeholder="Any" className={field} disabled={saving} />
      </label>
      <label className="text-xs font-semibold text-[#12342b]">Maximum price (₹)
        <input name="max" type="number" min="0.01" max="99999999.99" step="0.01"
          defaultValue={budget ?? ""} placeholder="Any" className={field} disabled={saving} />
      </label>
      <p className="col-span-2 text-xs text-[#50625a]">Leave a field blank for no limit.</p>
      {error && <p role="alert" className="col-span-2 text-sm text-red-800">{error}</p>}
      <div className="col-span-2 flex gap-2">
        <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#17463a] px-3 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? "Saving…" : "Save budget"}
        </button>
        <button type="button" disabled={saving} onClick={() => { setError(""); setEditing(false); }}
          className="min-h-11 rounded-lg px-3 text-sm font-medium text-[#17463a] hover:bg-[#f1f6ef]">Cancel</button>
      </div>
    </form>}
  </section>;
}
