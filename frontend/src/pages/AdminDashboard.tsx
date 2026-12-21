import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AdminCharts from "../components/AdminCharts";
import { AdminRecordEditor, CustomerEditor, OrderEditor } from "../components/AdminEditors";
import Icon from "../components/Icon";
import ShopVerseLogo from "../components/ShopVerseLogo";
import ThemeToggle from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import {
  getAdminData,
  statusLabels,
  type AdminOrder,
  type Customer,
  type DashboardData,
  type HomepageMetric,
  type HomepageMetrics,
  type OrderStatus,
} from "../services/adminService";
import { formatOrderPrice } from "../services/orderService";

const navigation = [
  { id: "overview", label: "Overview", icon: "dashboard" },
  { id: "customers", label: "Customers", icon: "users" },
  { id: "products", label: "Products", icon: "package" },
  { id: "orders", label: "Orders", icon: "orders" },
] as const;
type Section = (typeof navigation)[number]["id"];
const statusColor: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "bg-amber-50 text-amber-900",
  PLACED: "bg-blue-50 text-blue-900",
  CONFIRMED: "bg-emerald-50 text-emerald-900",
  SHIPPED: "bg-indigo-50 text-indigo-900",
  DELIVERED: "bg-emerald-50 text-emerald-900",
  CANCELLED: "bg-rose-50 text-rose-900",
};
const th = "whitespace-nowrap px-4 py-3 text-left text-xs font-semibold text-slate-600";
const td = "px-4 py-3";
const rowAction =
  "inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-[#17463a] hover:bg-emerald-50 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100";
const dateLabel = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

export default function AdminDashboard() {
  const { user } = useAuth();
  if (!user?.admin)
    return (
      <main className="mx-auto max-w-lg space-y-4 px-5 py-16">
        <h1 className="text-2xl font-semibold">Administrator access required</h1>
        <Link to="/" className="text-sm font-semibold text-blue-900 underline">
          Back to ShopVerse
        </Link>
      </main>
    );
  return <Dashboard name={user.fullName} />;
}

function Dashboard({ name }: { name: string }) {
  const [params, setParams] = useSearchParams();
  const current = navigation.find((item) => item.id === params.get("view")) ?? navigation[0];
  const [data, setData] = useState<DashboardData>();
  const [homepageMetrics, setHomepageMetrics] = useState<HomepageMetrics>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer>();
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder>();
  const [creating, setCreating] = useState<"customers" | "products">();
  const [editingProduct, setEditingProduct] = useState<number>();
  const request = useRef<AbortController | undefined>(undefined);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const [result, metrics] = await Promise.all([
        getAdminData<DashboardData>("/dashboard", controller.signal),
        getAdminData<HomepageMetrics>("/homepage-metrics", controller.signal).catch(
          () => undefined,
        ),
      ]);
      if (!controller.signal.aborted) {
        setData(result);
        setHomepageMetrics(metrics);
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : "Unable to load the dashboard.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const presence = new AbortController();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      getAdminData<number[]>("/presence", presence.signal)
        .then((onlineIds) => {
          if (!presence.signal.aborted)
            setData((current) => (current ? { ...current, onlineIds } : current));
        })
        .catch(() => {});
    }, 30_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      request.current?.abort();
      presence.abort();
    };
  }, [load]);

  function changeView(view: Section) {
    setQuery("");
    setParams(view === "overview" ? {} : { view });
  }

  async function customerSaved() {
    setSelectedCustomer(undefined);
    setNotice("Customer records updated.");
    await load();
  }

  async function orderSaved() {
    setSelectedOrder(undefined);
    setNotice("Order updated.");
    await load();
  }

  const needle = query.trim().toLowerCase();
  const contains = (...values: (string | number | null)[]) =>
    values.some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(needle),
    );
  const online = new Set(data?.onlineIds);

  return (
    <div className="min-h-screen bg-[#f4f7f4] text-[#152b24] lg:flex">
      <aside className="group hidden w-[4.75rem] shrink-0 transition-[width] duration-200 hover:w-56 focus-within:w-56 motion-reduce:transition-none lg:block">
        <nav
          aria-label="Admin sections"
          className="sticky top-0 flex h-screen w-full flex-col overflow-hidden bg-[#102e25] px-3 py-5 text-white"
        >
          <Link
            to="/"
            aria-label="ShopVerse storefront"
            className="mb-8 flex h-12 shrink-0 items-center gap-3 whitespace-nowrap"
          >
            <ShopVerseLogo className="size-12" />
            <span className="font-semibold opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
              ShopVerse
            </span>
          </Link>
          {navigation.map((item) => (
            <button
              type="button"
              key={item.id}
              title={item.label}
              aria-label={item.label}
              aria-current={current.id === item.id ? "page" : undefined}
              onClick={() => changeView(item.id)}
              className={`mb-2 flex min-h-12 w-full items-center gap-3 whitespace-nowrap rounded-xl pl-3.5 text-left text-sm font-semibold ${
                current.id === item.id
                  ? "bg-[#2a5647] text-white"
                  : "text-[#d5e4d9] hover:bg-white/10"
              }`}
            >
              <Icon name={item.icon} className="size-5 shrink-0" />
              <span className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                {item.label}
              </span>
            </button>
          ))}
        </nav>
      </aside>
      <main className="mx-auto min-w-0 max-w-[100rem] flex-1 px-4 pb-16 pt-5 sm:px-8 lg:px-10 lg:pt-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="text-sm font-semibold text-[#17463a] hover:underline">
            ← Storefront
          </Link>
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-600">
              Signed in as <strong className="text-slate-900">{name}</strong>
            </span>
            <div className="hidden lg:block">
              <ThemeToggle />
            </div>
          </div>
        </header>
        <nav
          aria-label="Admin sections"
          className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:hidden"
        >
          {navigation.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => changeView(item.id)}
              aria-current={current.id === item.id ? "page" : undefined}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#dbe4de] px-2 text-sm font-semibold ${current.id === item.id ? "bg-[#17463a] text-white" : "bg-white"}`}
            >
              <Icon name={item.icon} className="size-4" /> {item.label}
            </button>
          ))}
        </nav>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-[#12342b] p-5 text-white sm:p-7">
          <div>
            <p className="text-sm text-[#cfe6d2]">{dateLabel.format(new Date())}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
              {current.id === "overview" ? "Admin dashboard" : current.label}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#709384] px-3 text-sm font-semibold hover:bg-white/10 disabled:opacity-50"
          >
            <Icon name="refresh" className="size-4" /> {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        {error && (
          <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            {notice}
          </p>
        )}
        {!data && loading && (
          <p role="status" className="text-sm text-slate-600">
            Loading dashboard…
          </p>
        )}
        {data && current.id === "overview" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Metric
                label="Customers"
                value={data.customers.filter((customer) => !customer.administrator).length}
                icon="users"
              />
              <Metric label="Catalog products" value={data.products.length} icon="package" />
              <Metric label="Orders" value={data.orders.length} icon="orders" />
              <Metric
                label="Online now"
                value={data.customers.filter(({ id }) => online.has(id)).length}
                icon="user"
                note="Active in the last 2 minutes"
              />
            </div>
            <AdminCharts registrations={data.registrations} categories={data.categories} />
            <HomepageMetricsPanel metrics={homepageMetrics} />
            <OrdersTable
              title="Recent orders"
              orders={data.orders.slice(0, 6)}
              onSelect={setSelectedOrder}
            />
          </div>
        )}
        {data && current.id !== "overview" && (
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <label className="block max-w-md text-sm font-semibold">
              Search {current.label.toLowerCase()}
              <span className="mt-1 flex items-center gap-2 rounded-lg border border-[#cddad1] bg-white px-3">
                <Icon name="search" className="size-4 shrink-0 text-slate-500" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-lg text-sm outline-emerald-700"
                />
              </span>
            </label>
            {(current.id === "customers" || current.id === "products") && (
              <button
                type="button"
                onClick={() => setCreating(current.id === "products" ? "products" : "customers")}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white hover:bg-[#12342b]"
              >
                <Icon name="plus" className="size-4" />{" "}
                {current.id === "products" ? "Add product" : "Add customer"}
              </button>
            )}
          </div>
        )}
        {data && current.id === "customers" && (
          <Table
            title="Customer accounts"
            headers={["Name", "Email", "Verified mobile", "Joined", "Activity", "Actions"]}
            emptyMessage="No matching customers."
          >
            {data.customers
              .filter((customer) => contains(customer.name, customer.email, customer.mobile))
              .map((customer) => (
                <tr key={customer.id} className="group hover:bg-[#f4f8f5]">
                  <td className={td}>
                    <span className="font-semibold">{customer.name}</span>
                    {customer.administrator && (
                      <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-900">
                        Admin
                      </span>
                    )}
                    {customer.suspended && (
                      <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-xs text-rose-900">
                        Suspended
                      </span>
                    )}
                  </td>
                  <td className={td}>{customer.email}</td>
                  <td className={td}>
                    {customer.mobile ?? "No mobile"}
                    {customer.mobile && (
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 text-xs ${customer.mobileVerified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}
                      >
                        {customer.mobileVerified ? "Verified" : "Not verified"}
                      </span>
                    )}
                  </td>
                  <td className={td}>{customer.createdAt.slice(0, 10)}</td>
                  <td className={td}>
                    <span
                      className={
                        online.has(customer.id)
                          ? "font-semibold text-emerald-800"
                          : "text-slate-500"
                      }
                    >
                      {customer.suspended
                        ? "Suspended"
                        : online.has(customer.id)
                          ? "Online"
                          : "Offline"}
                    </span>
                  </td>
                  <td className={td}>
                    <button
                      type="button"
                      className={rowAction}
                      onClick={() => setSelectedCustomer(customer)}
                    >
                      <Icon name="edit" className="size-4" /> View / edit
                    </button>
                  </td>
                </tr>
              ))}
          </Table>
        )}
        {data && current.id === "products" && (
          <Table
            title="Inventory"
            headers={["Product", "Category", "Price", "Stock", "Actions"]}
            emptyMessage="No matching products."
          >
            {data.products
              .filter((product) => contains(product.name, product.category))
              .map((product) => (
                <tr key={product.id} className="group hover:bg-[#f4f8f5]">
                  <td className={td}>
                    <Link
                      to={`/products/${product.id}`}
                      state={{ returnTo: "/admin?view=products" }}
                      className="font-semibold text-[#17463a] hover:underline"
                    >
                      {product.name}
                    </Link>
                  </td>
                  <td className={td}>{product.category}</td>
                  <td className={td}>{formatOrderPrice(product.price)}</td>
                  <td className={td}>
                    <span
                      className={
                        product.availableQuantity < 5 ? "font-semibold text-amber-900" : ""
                      }
                    >
                      {product.availableQuantity === 0 ? "Out of stock" : product.availableQuantity}
                    </span>
                  </td>
                  <td className={td}>
                    <button
                      type="button"
                      onClick={() => setEditingProduct(product.id)}
                      className={rowAction}
                    >
                      <Icon name="edit" className="size-4" /> Edit product
                    </button>
                  </td>
                </tr>
              ))}
          </Table>
        )}
        {data && current.id === "orders" && (
          <OrdersTable
            title="Customer orders"
            onSelect={setSelectedOrder}
            orders={data.orders.filter((order) =>
              contains(
                order.id,
                order.customerName,
                statusLabels[order.status],
                order.shipmentLocation,
                ...order.products.map(({ name: productName }) => productName),
              ),
            )}
          />
        )}
      </main>
      {selectedCustomer && (
        <CustomerEditor
          key={selectedCustomer.id}
          customer={selectedCustomer}
          onClose={() => setSelectedCustomer(undefined)}
          onSaved={customerSaved}
        />
      )}
      {selectedOrder && (
        <OrderEditor
          key={selectedOrder.id}
          order={selectedOrder}
          onClose={() => setSelectedOrder(undefined)}
          onSaved={orderSaved}
        />
      )}
      {creating && (
        <AdminRecordEditor
          kind={creating}
          onClose={() => setCreating(undefined)}
          onSaved={async () => {
            setNotice(creating === "products" ? "Product added." : "Customer added.");
            setCreating(undefined);
            setQuery("");
            await load();
          }}
        />
      )}
      {editingProduct != null && (
        <AdminRecordEditor
          key={editingProduct}
          kind="products"
          productId={editingProduct}
          onClose={() => setEditingProduct(undefined)}
          onSaved={async () => {
            setEditingProduct(undefined);
            setNotice("Product updated.");
            await load();
          }}
        />
      )}
    </div>
  );
}

function HomepageMetricsPanel({ metrics }: { metrics?: HomepageMetrics }) {
  const placementName = (row: HomepageMetric) =>
    row.placement === "TOP_PICKS" ? "Top picks" : "Alternatives";
  const counts = (row: HomepageMetric) => (
    <>
      <td className={td}>{row.impressions}</td>
      <td className={td}>{row.clicks}</td>
      <td className={td}>{row.saves}</td>
      <td className={td}>{row.cartAdds}</td>
      <td className={td}>
        {row.impressions ? `${((100 * row.clicks) / row.impressions).toFixed(1)}%` : "—"}
      </td>
    </>
  );
  if (!metrics)
    return (
      <p className="rounded-xl bg-white p-4 text-sm text-slate-600">
        Homepage recommendation metrics are unavailable.
      </p>
    );
  const columns = ["Seen", "Clicked", "Saved", "Added to cart", "Click rate"];
  return (
    <div className="space-y-3">
      <Table
        title={`Homepage recommendations · Last ${metrics.days} days`}
        headers={["Placement", ...columns]}
        emptyMessage="No homepage recommendation activity yet."
      >
        {metrics.rows.map((row) => (
          <tr key={row.placement}>
            <th scope="row" className={`${td} text-left font-semibold`}>
              {placementName(row)}
            </th>
            {counts(row)}
          </tr>
        ))}
      </Table>
      <Table
        title="Most seen cards by placement"
        headers={["Product", "Placement", ...columns]}
        emptyMessage="Product activity will appear once shoppers see recommendation cards."
      >
        {metrics.products.map((row) => (
          <tr key={`${row.placement}:${row.productId}`}>
            <td className={td}>
              <Link
                to={`/products/${row.productId}`}
                className="font-semibold text-[#17463a] hover:underline"
              >
                {row.name}
              </Link>
            </td>
            <td className={td}>{placementName(row)}</td>
            {counts(row)}
          </tr>
        ))}
      </Table>
    </div>
  );
}

function Metric({
  label,
  value,
  icon,
  note,
}: {
  label: string;
  value: number;
  icon: Parameters<typeof Icon>[0]["name"];
  note?: string;
}) {
  return (
    <section className="rounded-2xl border border-[#dbe4de] bg-white p-4 sm:p-5">
      <span className="mb-3 grid size-9 place-items-center rounded-lg bg-[#eaf3eb] text-[#17463a]">
        <Icon name={icon} className="size-4" />
      </span>
      <h2 className="text-sm font-medium text-slate-600">{label}</h2>
      <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
        {value.toLocaleString("en-IN")}
      </div>
      {note && <p className="mt-1 text-xs text-slate-600">{note}</p>}
    </section>
  );
}

function Table({
  title,
  headers,
  emptyMessage,
  children,
}: {
  title: string;
  headers: string[];
  emptyMessage: string;
  children: ReactNode[];
}) {
  return (
    <section className="rounded-2xl border border-[#dbe4de] bg-white">
      <h2 className="px-4 py-4 text-lg font-semibold sm:px-5">{title}</h2>
      {children.length ? (
        <div
          role="region"
          aria-label={`${title} table`}
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700"
        >
          <table className="w-full text-sm">
            <thead className="bg-[#eff4f0]">
              <tr>
                {headers.map((header) => (
                  <th key={header} scope="col" className={th}>
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e3ebe5]">{children}</tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 pb-5 text-sm text-slate-600 sm:px-5">{emptyMessage}</p>
      )}
    </section>
  );
}

function OrdersTable({
  title,
  orders,
  onSelect,
}: {
  title: string;
  orders: AdminOrder[];
  onSelect: (order: AdminOrder) => void;
}) {
  return (
    <Table
      title={title}
      headers={[
        "Order",
        "Customer",
        "Products",
        "Status",
        "Destination / shipment",
        "Total",
        "Actions",
      ]}
      emptyMessage="No matching orders."
    >
      {orders.map((order) => (
        <tr key={order.id} className="group hover:bg-[#f4f8f5]">
          <td className={td}>
            <strong>#{order.id}</strong>
            <span className="block text-xs text-slate-500">{order.createdAt.slice(0, 10)}</span>
          </td>
          <td className={td}>{order.customerName}</td>
          <td className={td}>
            {order.products.map((product) => `${product.name} × ${product.quantity}`).join(", ")}
          </td>
          <td className={td}>
            <span
              className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusColor[order.status]}`}
            >
              {statusLabels[order.status]}
            </span>
          </td>
          <td className={td}>
            {[order.deliveryCity, order.deliveryState].filter(Boolean).join(", ") || "—"}
            {order.shipmentLocation && (
              <span className="block text-xs text-slate-600">{order.shipmentLocation}</span>
            )}
          </td>
          <td className={td}>{formatOrderPrice(order.totalAmount)}</td>
          <td className={td}>
            <button type="button" onClick={() => onSelect(order)} className={rowAction}>
              <Icon name="edit" className="size-4" /> Update
            </button>
          </td>
        </tr>
      ))}
    </Table>
  );
}
