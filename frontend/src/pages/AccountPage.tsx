import { useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useAccountRevision } from "../context/useAccountRevision";
import { getAccountData, updateAccountData, type SavedAddress } from "../services/orderService";
import Icon from "../components/Icon";
import AccountSecurity from "../components/AccountSecurity";
import WishlistPanel from "../components/WishlistPanel";

type Preferences = {
  name: string; email: string; orderNotifications: boolean; recommendationNotifications: boolean;
  preferredPaymentMethod: "CASH_ON_DELIVERY" | "RAZORPAY_TEST";
};

type AddressInput = { name: string; phone: string; address: string; city: string; state: string; pincode: string };
const emptyAddress: AddressInput = { name: "", phone: "", address: "", city: "", state: "", pincode: "" };
const fields = [
  { key: "name", label: "Full name", maxLength: 100 },
  { key: "phone", label: "Phone", maxLength: 16, pattern: "[+]?[0-9]{10,15}" },
  { key: "address", label: "Street address", maxLength: 200 },
  { key: "city", label: "City", maxLength: 100 },
  { key: "state", label: "State", maxLength: 100 },
  { key: "pincode", label: "PIN code", maxLength: 6, pattern: "[0-9]{6}" },
] as const;
const tabs = [
  { key: "settings", label: "Profile settings", icon: "settings", description: "Manage your name and sign-in email information." },
  { key: "addresses", label: "Saved addresses", icon: "pin", description: "Add, edit, delete, or choose a default delivery address." },
  { key: "wishlist", label: "Wishlist", icon: "heart", description: "See the products you’ve saved." },
  { key: "payments", label: "Payment preferences", icon: "card", description: "Choose or clear your default checkout method." },
  { key: "notifications", label: "Notification settings", icon: "bell", description: "Choose which updates you want from ShopVerse." },
] as const;
const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3";
const primaryClass = "min-h-11 rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white hover:bg-[#12342b] disabled:opacity-50";
const links = [
  ...tabs.map((tab) => ({ ...tab, to: `/account/${tab.key}` })),
  { key: "orders", label: "My orders", icon: "orders", description: "Track orders, view invoices, and manage cancellations.", to: "/orders" },
] as const;

export default function AccountPage() {
  const revision = useAccountRevision();
  return <AccountContent key={revision} />;
}

function AccountContent() {
  const { section } = useParams();
  const { user, logout } = useAuth();
  const { flushCart } = useCart();
  const [logoutError, setLogoutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const active = tabs.find(({ key }) => key === section);

  async function signOut() {
    setSigningOut(true);
    setLogoutError("");
    try {
      await flushCart();
      await logout({ toStorefront: true });
    } catch {
      setLogoutError("Unable to log out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f8f3]">
      <main className="mx-auto max-w-6xl px-3 py-5 sm:px-6 sm:py-8">
        <Link to="/" className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#17463a] hover:underline">
          <Icon name="previous" className="size-4" /> Back to shop
        </Link>
        <header className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#12342b] p-5 text-white sm:p-7">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#e2efad] text-[#12342b]"><Icon name="user" /></span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-xl font-semibold">{user?.fullName ?? "Your ShopVerse account"}</p>
            {user?.email && <p className="break-all text-sm text-[#e7ebd6]">{user.email}</p>}
          </div>
        </header>
        <div className="mt-5 grid items-start gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label="Account sections" className="flex flex-wrap gap-1 rounded-2xl border border-[#deded5] bg-white p-2 md:flex-col">
            <NavLink end to="/account" className={({ isActive }) => navigationClass(isActive)}>
              <Icon name="user" className="size-4 shrink-0" /> Overview
            </NavLink>
            {links.map(({ key, label, icon, to }) => (
              <NavLink key={key} to={to} className={({ isActive }) => navigationClass(isActive)}>
                <Icon name={icon} className="size-4 shrink-0" /> {label}
              </NavLink>
            ))}
            {user?.admin && <Link to="/admin" className={navigationClass(false)}>
              <Icon name="dashboard" className="size-4 shrink-0" /> Admin dashboard
            </Link>}
            <button type="button" onClick={() => void signOut()} disabled={signingOut}
              className={navigationClass(false) + " text-red-800"}>
              <Icon name="logout" className="size-4 shrink-0" /> {signingOut ? "Logging out…" : "Log out"}
            </button>
            {logoutError && <p role="alert" className="px-2 text-xs text-red-800">{logoutError}</p>}
          </nav>
          <section className="min-w-0 rounded-2xl border border-[#deded5] bg-white p-4 sm:p-6">
            <h1 className="mb-4 text-2xl font-semibold tracking-tight text-[#12342b]">{active?.label ?? "Account overview"}</h1>
            {!active ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {links.map(({ key, label, description, icon, to }) => (
                  <Link key={key} to={to} className="group flex min-w-0 items-start gap-3 rounded-xl border border-[#deded5] p-3 hover:bg-[#f7f8ee]">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#e7ebd6] text-[#12342b]"><Icon name={icon} className="size-4" /></span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#12342b] group-hover:underline">{label}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">{description}</p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : active.key === "addresses" ? <AddressBook />
              : active.key === "wishlist" ? <WishlistPanel />
                : <PreferencesForm key={active.key} section={active.key} />}
            {active?.key === "settings" && <AccountSecurity />}
          </section>
        </div>
      </main>
    </div>
  );
}

function navigationClass(active: boolean) {
  return `inline-flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold sm:text-sm ${active
    ? "bg-[#dce9c6] text-[#12342b]" : "text-slate-800 hover:bg-[#f4f5ec]"}`;
}

function PreferencesForm({ section }: { section: "settings" | "notifications" | "payments" }) {
  const { refreshUser } = useAuth();
  const [profile, setProfile] = useState<Preferences>();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getAccountData<Preferences>("", controller.signal).then(setProfile)
      .catch((error: Error) => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!profile || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const path = section === "settings" ? "" : section === "payments" ? "/payment-preference" : "/notifications";
      const payload = section === "settings" ? { name: profile.name }
        : section === "payments" ? { method: profile.preferredPaymentMethod }
          : { orders: profile.orderNotifications, recommendations: profile.recommendationNotifications };
      const updated = await updateAccountData<Preferences>(`/api/account${path}`, "PUT", payload);
      setProfile(updated);
      if (section === "settings") await refreshUser();
      setMessage("Saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save.");
    } finally {
      setSaving(false);
    }
  }

  async function clearPayment() {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      setProfile(await updateAccountData<Preferences>("/api/account/payment-preference", "DELETE"));
      setMessage("Payment preference cleared. Checkout defaults to cash on delivery.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to clear your payment preference.");
    } finally {
      setSaving(false);
    }
  }

  if (!profile) return <p role="status">{message || "Loading account settings…"}</p>;
  return (
    <form onSubmit={save} className="max-w-md space-y-4">
      {section === "settings" && <>
        <label className="block text-sm font-medium">Full name
          <input value={profile.name} required maxLength={100}
            onChange={(event) => setProfile({ ...profile, name: event.target.value })} className={fieldClass} />
        </label>
        <p className="text-sm text-slate-700">Sign-in email: {profile.email}</p>
      </>}
      {section === "notifications" && <>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={profile.orderNotifications}
            onChange={(event) => setProfile({ ...profile, orderNotifications: event.target.checked })} /> Order updates
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={profile.recommendationNotifications}
            onChange={(event) => setProfile({ ...profile, recommendationNotifications: event.target.checked })} /> Product recommendations
        </label>
        <p className="text-sm text-slate-600">Preferences are saved to your account. Notification delivery is pending.</p>
      </>}
      {section === "payments" && <>
        <p className="text-sm text-slate-600">No saved cards. The hosted checkout handles card details.</p>
        <label className="block text-sm font-medium">Preferred payment method
          <select value={profile.preferredPaymentMethod} className={fieldClass}
            onChange={(event) => setProfile({ ...profile, preferredPaymentMethod: event.target.value as Preferences["preferredPaymentMethod"] })}>
            <option value="CASH_ON_DELIVERY">Cash on delivery</option>
            <option value="RAZORPAY_TEST">Razorpay Test Mode, when available</option>
          </select>
        </label>
      </>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className={primaryClass}>{saving ? "Saving…" : "Save preferences"}</button>
        {section === "payments" && <button type="button" onClick={() => void clearPayment()} disabled={saving}
          className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Clear payment preference</button>}
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
    </form>
  );
}

function AddressBook() {
  const [addresses, setAddresses] = useState<SavedAddress[]>();
  const [editor, setEditor] = useState<{ id?: number; values: AddressInput }>();
  const [removing, setRemoving] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getAccountData<SavedAddress[]>("/addresses", controller.signal).then(setAddresses)
      .catch((error: Error) => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, []);

  async function saveAddress(event: FormEvent) {
    event.preventDefault();
    if (!editor || busy) return;
    const id = editor.id;
    setBusy(true);
    setMessage("");
    try {
      const updated = await updateAccountData<SavedAddress>(`/api/account/addresses${id ? `/${id}` : ""}`,
        id ? "PUT" : "POST", editor.values);
      setAddresses((previous) => id ? previous?.map((address) => address.id === id ? updated : address)
        : [updated, ...(previous ?? [])].sort((a, b) => Number(b.defaultAddress) - Number(a.defaultAddress)));
      setEditor(undefined);
      setMessage("Address saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save the address.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAddress(id: number) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await updateAccountData<void>(`/api/account/addresses/${id}`, "DELETE");
      setAddresses((previous) => {
        const remaining = previous?.filter((address) => address.id !== id);
        return previous?.some((address) => address.id === id && address.defaultAddress)
          ? remaining?.map((address, index) => index === 0 ? { ...address, defaultAddress: true } : address)
          : remaining;
      });
      if (editor?.id === id) setEditor(undefined);
      setRemoving(undefined);
      setMessage("Address removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to remove the address.");
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(id: number) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      setAddresses(await updateAccountData<SavedAddress[]>(`/api/account/addresses/${id}/default`, "PUT"));
      setMessage("Default delivery address updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update your default address.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!addresses && !message && <p role="status">Loading addresses…</p>}
      {addresses?.length === 0 && <p>You have no saved addresses.</p>}
      {addresses?.map((address) => (
        <article key={address.id} className="rounded-xl border border-[#deded5] bg-[#fcfcf8] p-4 text-sm">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{address.name}</h2>
            {address.defaultAddress && <span className="rounded-full bg-[#dce9c6] px-2 py-0.5 text-xs font-medium text-[#12342b]">Default</span>}
          </div>
          <p>{address.address}, {address.city}, {address.state} {address.pincode}</p>
          <p>{address.phone}</p>
          <div className="mt-2 flex flex-wrap gap-4">
            <button type="button" disabled={busy} className="min-h-10 text-blue-800 underline"
              onClick={() => setEditor({ id: address.id, values: { ...address, phone: address.phone ?? "", state: address.state ?? "" } })}>Edit</button>
            <button type="button" disabled={busy} className="min-h-10 text-red-800 underline"
              onClick={() => setRemoving(address.id)}>Delete</button>
            {!address.defaultAddress && <button type="button" disabled={busy} className="min-h-10 text-[#17463a] underline"
              onClick={() => void makeDefault(address.id)}>Set as default</button>}
          </div>
          {removing === address.id && <div className="mt-2 flex flex-wrap items-center gap-3">
            <span>Remove this saved address?</span>
            <button type="button" disabled={busy} className="min-h-11 font-semibold text-red-800" onClick={() => void deleteAddress(address.id)}>Confirm deletion</button>
            <button type="button" onClick={() => setRemoving(undefined)}>Keep address</button>
          </div>}
        </article>
      ))}
      {addresses && !editor && <button type="button" className={primaryClass} onClick={() => setEditor({ values: emptyAddress })}>Add address</button>}
      {editor && <form onSubmit={saveAddress} className="grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">{editor.id ? "Edit address" : "New delivery address"}</h2>
        {fields.map(({ key, label, maxLength, ...options }) => (
          <label key={key} className={`text-sm font-medium ${key === "address" ? "sm:col-span-2" : ""}`}>{label}
            <input required maxLength={maxLength} {...options} className={fieldClass} value={editor.values[key]}
              onChange={(event) => setEditor({ ...editor, values: { ...editor.values, [key]: event.target.value } })} />
          </label>
        ))}
        <div className="flex gap-3 sm:col-span-2">
          <button disabled={busy} className={primaryClass}>Save address</button>
          <button type="button" disabled={busy} className="min-h-11 px-3" onClick={() => setEditor(undefined)}>Close</button>
        </div>
      </form>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  );
}
