import { useState } from "react";
import type { ChartPoint } from "../services/adminService";

const dayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });

export default function AdminCharts({
  registrations,
  categories,
}: {
  registrations: ChartPoint[];
  categories: ChartPoint[];
}) {
  const [day, setDay] = useState<number>();
  const [category, setCategory] = useState<number>();
  const daysMax = Math.max(1, ...registrations.map(({ value }) => value));
  const categoryMax = Math.max(1, ...categories.map(({ value }) => value));
  const activeDay = day ?? Math.max(0, registrations.length - 1);
  const shownCategories = categories.slice(0, 7);
  const current = registrations[activeDay];

  return (
    <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
      <section
        aria-labelledby="registrations-title"
        className="rounded-2xl border border-[#dbe4de] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="registrations-title" className="text-lg font-semibold tracking-tight">
              New customers
            </h2>
            <p className="mt-1 text-sm text-slate-600">Registrations over the last 7 days</p>
          </div>
          {current && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
              {current.label.slice(5)} · {current.value}{" "}
              {current.value === 1 ? "customer" : "customers"}
            </p>
          )}
        </div>
        <div className="mt-6 grid h-48 grid-cols-7 gap-1.5 sm:gap-3">
          {registrations.map((point, index) => (
            <button
              key={point.label}
              type="button"
              onPointerEnter={() => setDay(index)}
              onFocus={() => setDay(index)}
              onClick={() => setDay(index)}
              aria-label={`${dayLabel.format(new Date(point.label))}, ${point.label}: ${point.value} registrations`}
              className="group flex min-w-0 flex-col justify-end gap-2 rounded-lg p-1 focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              <span className="flex h-full items-end border-b border-[#dbe4de] bg-[linear-gradient(to_top,#e9efeb_1px,transparent_1px)] [background-size:100%_25%]">
                <span
                  style={{ height: `${Math.max(3, (100 * point.value) / daysMax)}%` }}
                  className={`mx-auto block w-3/4 rounded-t-md transition-colors ${index === activeDay ? "bg-[#26735b]" : "bg-[#a6d6b9] group-hover:bg-[#26735b]"}`}
                />
              </span>
              <span className="text-center text-[11px] font-medium text-slate-600">
                {dayLabel.format(new Date(point.label))}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section
        aria-labelledby="category-title"
        className="rounded-2xl border border-[#dbe4de] bg-white p-5 sm:p-6"
      >
        <h2 id="category-title" className="text-lg font-semibold tracking-tight">
          Products by category
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {categories.length > 7
            ? "Top 7 categories by product count"
            : "Product count across the catalog"}
        </p>
        {shownCategories.length ? (
          <div className="mt-4 space-y-1">
            {shownCategories.map((point, index) => (
              <button
                key={point.label}
                type="button"
                onPointerEnter={() => setCategory(index)}
                onFocus={() => setCategory(index)}
                onClick={() => setCategory(index)}
                className={`block w-full rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-emerald-700 ${category === index ? "bg-emerald-50" : ""}`}
              >
                <span className="flex justify-between gap-3 text-xs font-medium">
                  <span>{point.label}</span>
                  <span>
                    {point.value}
                    <span className="sr-only"> products</span>
                  </span>
                </span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#edf2ee]">
                  <span
                    className={`block h-full rounded-full ${category === index ? "bg-[#206650]" : "bg-[#78b698]"}`}
                    style={{ width: `${(100 * point.value) / categoryMax}%` }}
                  />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-600">No products in the catalog.</p>
        )}
      </section>
    </div>
  );
}
