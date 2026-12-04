import { useState, type FormEvent, type ReactNode } from "react";
import Icon from "./Icon";

type Props = {
  min: string;
  max: string;
  selectedColors: string[];
  colors: string[];
  hasUnspecifiedColor: boolean;
  detailFilters: { key: string; label: string; options: string[]; selected: string[] }[];
  rating: string;
  ratingOptions: string[];
  inStock: boolean;
  showAvailability: boolean;
  onPriceChange: (min: string, max: string) => void;
  onFilterChange: (key: string, value: string) => void;
  onToggleOption: (key: string, value: string) => void;
};

const field = "mt-1 block min-h-11 w-full rounded-lg border border-[#deded5] bg-white px-2 text-sm text-slate-950";

function FilterGroup({ label, selected, children }: { label: string; selected?: string; children: ReactNode }) {
  return <details className="group border-t border-[#e4e9e1]">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-sm py-2 text-sm font-semibold text-[#12342b] hover:text-[#306253] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#306253] [&::-webkit-details-marker]:hidden">
      <span className="min-w-0">{label}
        {selected && <span className="block break-words text-xs font-normal text-[#50625a]">{selected}</span>}
      </span>
      <Icon name="chevron" className="size-4 shrink-0 group-open:rotate-180" />
    </summary>
    <div className="pb-3">{children}</div>
  </details>;
}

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

  const filters = [
    ...props.detailFilters,
    ...(props.colors.length ? [{ key: "color", label: "Color", selected: props.selectedColors,
      options: [...props.colors, ...(props.hasUnspecifiedColor ? ["__unspecified__"] : [])] }] : []),
    ...(props.ratingOptions.length ? [{ key: "rating", label: "Minimum rating",
      selected: props.rating ? [props.rating] : [], options: ["", ...props.ratingOptions] }] : []),
  ];
  const optionLabel = (key: string, value: string) => !value ? "Any rating" : key === "rating" ? `${value} stars & up`
    : value === "__unspecified__" ? "Color not specified" : value;

  return (
    <section aria-label="Catalog filters">
      {filters.map(({ key, label, options, selected }) => {
        const multiple = key !== "rating";
        const summary = selected.length > 2 ? `${selected.length} selected`
          : selected.map((value) => optionLabel(key, value)).join(", ");
        return <FilterGroup key={key} label={label} selected={summary}>
          <fieldset aria-label={label} className="max-h-56 overflow-y-auto">
            {options.map((value) => <label key={value}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-slate-700 hover:bg-[#eff4ed] has-checked:bg-[#e6efdf]">
              <input type={multiple ? "checkbox" : "radio"} name={`catalog-${key}`} className="size-4 shrink-0 accent-[#17463a]" value={value}
                checked={selected.includes(value) || (!multiple && !value && selected.length === 0)}
                onChange={() => multiple ? props.onToggleOption(key, value) : props.onFilterChange(key, value)} />
              <span className="break-words">{optionLabel(key, value)}</span>
            </label>)}
          </fieldset>
          {multiple && selected.length > 0 && <button type="button" onClick={() => props.onFilterChange(key, "")}
            aria-label={`Clear ${label} selections`} className="mt-1 min-h-9 px-2 text-sm font-medium text-[#17463a] hover:underline">
            Clear selection
          </button>}
        </FilterGroup>;
      })}
      <FilterGroup label="Price" selected={props.min || props.max ? `₹${props.min || "0"} – ${props.max ? `₹${props.max}` : "Any"}` : ""}>
      <form key={`${props.min}:${props.max}`} onSubmit={applyPrice} className="grid min-w-0 grid-cols-2 items-end gap-2">
        <label className="text-xs font-semibold text-slate-700">Min price (₹)
          <input name="min" className={field} type="number" min="0" step="0.01" defaultValue={props.min} placeholder="Any" />
        </label>
        <label className="text-xs font-semibold text-slate-700">Max price (₹)
          <input name="max" className={field} type="number" min="0" step="0.01" defaultValue={props.max} placeholder="Any" />
        </label>
        <div className="col-span-2 flex flex-wrap gap-2">
          <button type="submit" className="min-h-11 rounded-lg bg-[#17463a] px-3 text-sm font-semibold text-white">Apply price</button>
          {(props.min || props.max) && <button type="button" onClick={() => props.onPriceChange("", "")}
            className="min-h-11 rounded-lg px-2 text-sm font-medium text-[#17463a] hover:bg-slate-100">Clear price</button>}
        </div>
        {error && <p role="alert" className="col-span-full text-xs font-medium text-red-800">{error}</p>}
      </form>
      </FilterGroup>
      {props.showAvailability && <label className="flex min-h-11 items-center gap-2 border-t border-[#e4e9e1] text-sm font-medium text-[#17463a]">
        <input type="checkbox" className="size-4 accent-[#17463a]" checked={props.inStock}
          onChange={(event) => props.onFilterChange("stock", event.target.checked ? "1" : "")} />
        In stock only
      </label>}
    </section>
  );
}
