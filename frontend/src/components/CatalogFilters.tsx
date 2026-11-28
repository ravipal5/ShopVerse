import { useState, type FormEvent } from "react";

type Props = {
  min: string;
  max: string;
  color: string;
  colors: string[];
  hasUnspecifiedColor: boolean;
  onPriceChange: (min: string, max: string) => void;
  onColorChange: (color: string) => void;
};

const field = "mt-1 block min-h-11 w-full rounded-lg border border-[#deded5] bg-white px-2 text-sm text-slate-950";

export default function CatalogFilters(props: Props) {
  const [error, setError] = useState("");

  function applyPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const min = String(data.get("min") ?? "");
    const max = String(data.get("max") ?? "");
    if (min && max && Number(min) > Number(max)) {
      setError("Minimum price must be lower than or equal to maximum price.");
      return;
    }
    setError("");
    props.onPriceChange(min, max);
  }

  return (
    <section aria-label="Catalog filters" className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-[#deded5] bg-white p-3">
      <label className="min-w-30 flex-1 text-xs font-semibold text-slate-700 sm:flex-none">
        Color
        <select className={field} value={props.color} onChange={(event) => props.onColorChange(event.target.value)}>
          <option value="">All colors</option>
          {props.colors.map((color) => <option key={color} value={color}>{color}</option>)}
          {props.hasUnspecifiedColor && <option value="__unspecified__">Color not specified</option>}
        </select>
      </label>
      <form onSubmit={applyPrice} className="grid w-full min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end gap-2 sm:w-auto sm:grid-cols-[minmax(5.5rem,9rem)_minmax(5.5rem,9rem)_auto]">
        <label className="text-xs font-semibold text-slate-700">Min price (₹)
          <input name="min" className={field} type="number" min="0" step="0.01" defaultValue={props.min} placeholder="Any" />
        </label>
        <label className="text-xs font-semibold text-slate-700">Max price (₹)
          <input name="max" className={field} type="number" min="0" step="0.01" defaultValue={props.max} placeholder="Any" />
        </label>
        <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1">
          <button type="submit" className="min-h-11 rounded-lg bg-[#17463a] px-3 text-sm font-semibold text-white">Apply price</button>
          {(props.min || props.max) && <button type="button" onClick={() => props.onPriceChange("", "")}
            className="min-h-11 rounded-lg px-2 text-sm font-medium text-[#17463a] hover:bg-slate-100">Clear price</button>}
        </div>
        {error && <p role="alert" className="col-span-full text-xs font-medium text-red-800">{error}</p>}
      </form>
    </section>
  );
}
