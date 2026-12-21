import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  statusLabels,
  type AdminOrder,
  type Customer,
  type OrderStatus,
} from "../services/adminService";
import { formatOrderPrice, updateAccountData } from "../services/orderService";
import { getProductById, type Product } from "../services/productService";
import { AccountEmailInput, MobileNumberInput } from "./ContactInputs";
import { useAuth } from "../context/AuthContext";
import AddressBook from "./AddressBook";

const field =
  "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-50";
const saveButton =
  "min-h-11 rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white hover:bg-[#12342b] disabled:opacity-50";

function EditorDialog({
  title,
  busy,
  onClose,
  children,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="admin-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-lg overflow-auto border-l border-[#dbe4de] bg-white p-5 text-slate-950 shadow-xl backdrop:bg-slate-950/40 sm:p-7"
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <h2 id="admin-editor-title" className="text-xl font-semibold">
          {title}
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          Close
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function AdminRecordEditor({
  kind,
  productId,
  onClose,
  onSaved,
}: {
  kind: "customers" | "products";
  productId?: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [product, setProduct] = useState<Product>();
  const isProduct = kind === "products";
  const title = isProduct ? (productId == null ? "Add product" : "Edit product") : "Add customer";

  useEffect(() => {
    if (productId == null) return;
    const controller = new AbortController();
    getProductById(productId, controller.signal)
      .then((item) => {
        if (!controller.signal.aborted) setProduct(item);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Unable to load product details.");
      });
    return () => controller.abort();
  }, [productId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const value = (name: string) => String(values.get(name) ?? "");
    const payload = isProduct
      ? {
          name: value("name"),
          category: value("category"),
          price: Number(value("price")),
          originalPrice: value("originalPrice") ? Number(value("originalPrice")) : null,
          availableQuantity: Number(value("stock")),
          color: value("color"),
          description: value("description"),
          image: value("image"),
          galleryImages: value("gallery")
            .split(/\r?\n/)
            .map((url) => url.trim())
            .filter(Boolean),
        }
      : { fullName: value("name"), email: value("email").trim(), password: value("password") };
    setBusy(true);
    setError("");
    try {
      await updateAccountData(
        `/api/admin/${kind}${productId == null ? "" : `/${productId}`}`,
        productId == null ? "POST" : "PUT",
        payload,
      );
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the new record.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog title={title} busy={busy} onClose={onClose}>
      {productId != null && !product ? (
        <p role={error ? "alert" : "status"}>{error || "Loading product details…"}</p>
      ) : (
        <form onSubmit={save}>
          <fieldset disabled={busy} className="space-y-4">
            <label className="block text-sm font-medium">
              {isProduct ? "Product name" : "Full name"}
              <input
                name="name"
                required
                maxLength={isProduct ? 255 : 100}
                defaultValue={product?.name}
                className={field}
              />
            </label>
            {isProduct ? (
              <>
                <label className="block text-sm font-medium">
                  Category
                  <input
                    name="category"
                    required
                    maxLength={255}
                    defaultValue={product?.category}
                    className={field}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium">
                    Price in ₹
                    <input
                      name="price"
                      type="number"
                      required
                      min="0.01"
                      max="99999999.99"
                      step="0.01"
                      defaultValue={product?.price}
                      className={field}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    {productId == null ? "Starting stock" : "Available stock"}
                    <input
                      name="stock"
                      type="number"
                      required
                      min="0"
                      max="2147483647"
                      step="1"
                      defaultValue={product?.availableQuantity ?? 0}
                      className={field}
                    />
                  </label>
                </div>
                <label className="block text-sm font-medium">
                  Original price in ₹
                  <input
                    name="originalPrice"
                    type="number"
                    min="0.01"
                    max="99999999.99"
                    step="0.01"
                    defaultValue={product?.originalPrice ?? ""}
                    className={field}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Color
                  <input
                    name="color"
                    maxLength={40}
                    defaultValue={product?.color ?? ""}
                    className={field}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Description
                  <textarea
                    name="description"
                    maxLength={3000}
                    rows={3}
                    defaultValue={product?.description ?? ""}
                    className={field}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Main photo URL
                  <input
                    name="image"
                    type="url"
                    maxLength={255}
                    defaultValue={product?.image ?? ""}
                    className={field}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Additional photo URLs
                  <textarea
                    name="gallery"
                    rows={3}
                    maxLength={12012}
                    defaultValue={product?.galleryImages?.join("\n")}
                    placeholder="One URL per line, up to 12"
                    className={field}
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block text-sm font-medium">
                  Email
                  <input
                    name="email"
                    required
                    type="email"
                    maxLength={255}
                    className={field}
                    placeholder="Gmail or Outlook address"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Initial password
                  <input
                    name="password"
                    required
                    type="password"
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    className={field}
                  />
                </label>
                <p className="text-sm text-slate-600">
                  The customer can use this password to sign in and set a new one in Profile
                  Settings.
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                {error}
              </p>
            )}
            <button type="submit" className={saveButton}>
              {busy ? "Saving…" : productId == null ? title : "Save product"}
            </button>
          </fieldset>
        </form>
      )}
    </EditorDialog>
  );
}

export function CustomerEditor({
  customer,
  onClose,
  onSaved,
}: {
  customer: Customer;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { user, refreshUser } = useAuth();
  const ownAccount = user?.id === customer.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await updateAccountData(`/api/admin/customers/${customer.id}`, "PUT", {
        name: values.get("name"),
        email: values.get("email"),
        mobile: values.get("mobile"),
        password: values.get("password"),
        administrator: values.get("role") === "admin",
        suspended: values.get("status") === "suspended",
        preferredPaymentMethod: values.get("preferredPaymentMethod"),
        orderNotifications: values.has("orderNotifications"),
        recommendationNotifications: values.has("recommendationNotifications"),
      });
      if (ownAccount) await refreshUser();
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The customer could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteCustomer() {
    setBusy(true);
    setError("");
    try {
      await updateAccountData(`/api/admin/customers/${customer.id}`, "DELETE");
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The customer could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog
      title={customer.administrator ? "Administrator details" : "Customer details"}
      busy={busy}
      onClose={onClose}
    >
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      <form onSubmit={save}>
        <fieldset disabled={busy} className="space-y-4">
          <label className="block text-sm font-medium">
            Full name
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={customer.name}
              className={field}
            />
          </label>
          <label className="block text-sm font-medium">
            Email
            <AccountEmailInput
              name="email"
              required
              defaultValue={customer.email}
              className={field}
            />
          </label>
          <label className="block text-sm font-medium">
            Mobile number
            <MobileNumberInput required={false} defaultValue={customer.mobile ?? ""} />
          </label>
          <label className="block text-sm font-medium">
            New password (optional)
            <input
              name="password"
              type="password"
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              className={field}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Account role
              <select
                name="role"
                defaultValue={customer.administrator ? "admin" : "customer"}
                className={field}
              >
                <option value="customer">Customer</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Account status
              <select
                name="status"
                defaultValue={customer.suspended ? "suspended" : "active"}
                className={field}
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium">
            Preferred payment method
            <select
              name="preferredPaymentMethod"
              defaultValue={customer.preferredPaymentMethod}
              className={field}
            >
              <option value="CASH_ON_DELIVERY">Cash on delivery</option>
              <option value="RAZORPAY_TEST">Online payment</option>
            </select>
          </label>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[#f1f5f2] p-3 text-sm">
            <div>
              <dt className="text-slate-600">Mobile verification</dt>
              <dd className="font-medium">
                {customer.mobile
                  ? customer.mobileVerified
                    ? "Verified"
                    : "Not verified"
                  : "No mobile number"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-600">Joined</dt>
              <dd className="font-medium">{customer.createdAt.slice(0, 10)}</dd>
            </div>
          </dl>
          <label className="flex items-center gap-2 text-sm">
            <input
              name="orderNotifications"
              type="checkbox"
              defaultChecked={customer.orderNotifications}
            />{" "}
            Order notifications
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              name="recommendationNotifications"
              type="checkbox"
              defaultChecked={customer.recommendationNotifications}
            />{" "}
            Recommendation notifications
          </label>
          <button className={saveButton}>Save changes</button>
        </fieldset>
      </form>
      <section className="mt-6 border-t border-[#dbe4de] pt-4">
        <h3 className="mb-3 font-semibold">Saved addresses</h3>
        <AddressBook key={customer.id} customerId={customer.id} />
      </section>
      {!ownAccount && (
        <section className="mt-6 border-t border-[#dbe4de] pt-4">
          {confirmDelete ? (
            <>
              <p className="text-sm text-rose-900">
                Delete {customer.name}’s account and saved data? Past orders remain in order
                history.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteCustomer()}
                  className="min-h-11 rounded-lg bg-rose-800 px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Confirm deletion
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold"
                >
                  Keep account
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="min-h-11 text-sm font-semibold text-rose-800 underline"
            >
              Delete account
            </button>
          )}
        </section>
      )}
    </EditorDialog>
  );
}

export function OrderEditor({
  order,
  onClose,
  onSaved,
}: {
  order: AdminOrder;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [shipmentLocation, setShipmentLocation] = useState(order.shipmentLocation ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locationEnabled = status === "SHIPPED" || status === "DELIVERED";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await updateAccountData(`/api/admin/orders/${order.id}/fulfilment`, "PUT", {
        status,
        shipmentLocation,
      });
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The order could not be updated.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <EditorDialog title={`Order #${order.id}`} busy={busy} onClose={onClose}>
      <div className="mb-5 rounded-xl bg-[#f1f5f2] p-4 text-sm">
        <p className="font-semibold">{order.customerName}</p>
        <p className="mt-1 text-slate-600">
          {[order.deliveryCity, order.deliveryState].filter(Boolean).join(", ")}
        </p>
        <ul className="mt-3 space-y-1">
          {order.products.map((product, index) => (
            <li key={index}>
              {product.name} × {product.quantity}
            </li>
          ))}
        </ul>
        <p className="mt-3 font-semibold">{formatOrderPrice(order.totalAmount)}</p>
      </div>
      <form onSubmit={save} className="space-y-4">
        <label className="block text-sm font-medium">
          Order status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as OrderStatus)}
            disabled={busy}
            className={field}
          >
            {order.statusChoices.map((choice) => (
              <option key={choice} value={choice}>
                {statusLabels[choice]}
              </option>
            ))}
          </select>
        </label>
        {locationEnabled && (
          <label className="block text-sm font-medium">
            Shipment location
            <input
              className={field}
              value={shipmentLocation}
              maxLength={160}
              disabled={busy}
              onChange={(event) => setShipmentLocation(event.target.value)}
              placeholder="e.g. Pune sorting centre"
            />
          </label>
        )}
        {status === "CANCELLED" && status !== order.status && (
          <p className="text-sm text-rose-800">Cancelling this order returns its items to stock.</p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        )}
        <button
          className={saveButton}
          disabled={
            busy ||
            (status === order.status && shipmentLocation.trim() === (order.shipmentLocation ?? ""))
          }
        >
          {busy ? "Updating…" : "Update order"}
        </button>
      </form>
    </EditorDialog>
  );
}
