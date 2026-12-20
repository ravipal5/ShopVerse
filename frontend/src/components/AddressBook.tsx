import { useEffect, useState, type FormEvent } from "react";
import { getAccountData, updateAccountData, type SavedAddress } from "../services/orderService";
import { getAdminData, type CustomerDetails } from "../services/adminService";

type AddressInput = {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};
const emptyAddress: AddressInput = {
  name: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
};
const fields = [
  { key: "name", label: "Full name", maxLength: 100 },
  { key: "phone", label: "Phone", maxLength: 16, pattern: "[+]?[0-9]{10,15}" },
  { key: "address", label: "Street address", maxLength: 200 },
  { key: "city", label: "City", maxLength: 100 },
  { key: "state", label: "State", maxLength: 100 },
  { key: "pincode", label: "PIN code", maxLength: 6, pattern: "[0-9]{6}" },
] as const;
const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3";
const primaryClass =
  "min-h-11 rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white hover:bg-[#12342b] disabled:opacity-50";

export default function AddressBook({ customerId }: { customerId?: number }) {
  const prefix =
    customerId == null ? "/api/account/addresses" : `/api/admin/customers/${customerId}/addresses`;
  const [addresses, setAddresses] = useState<SavedAddress[]>();
  const [editor, setEditor] = useState<{ id?: number; values: AddressInput }>();
  const [removing, setRemoving] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const request =
      customerId == null
        ? getAccountData<SavedAddress[]>("/addresses", controller.signal)
        : getAdminData<CustomerDetails>(`/customers/${customerId}`, controller.signal).then(
            (details) => details.addresses,
          );
    request.then(setAddresses).catch((error: Error) => {
      if (!controller.signal.aborted) setMessage(error.message);
    });
    return () => controller.abort();
  }, [customerId]);

  async function saveAddress(event: FormEvent) {
    event.preventDefault();
    if (!editor || busy) return;
    const id = editor.id;
    setBusy(true);
    setMessage("");
    try {
      const updated = await updateAccountData<SavedAddress>(
        `${prefix}${id ? `/${id}` : ""}`,
        id ? "PUT" : "POST",
        editor.values,
      );
      setAddresses((previous) =>
        id
          ? previous?.map((address) => (address.id === id ? updated : address))
          : [updated, ...(previous ?? [])].sort(
              (a, b) => Number(b.defaultAddress) - Number(a.defaultAddress),
            ),
      );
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
      await updateAccountData<void>(`${prefix}/${id}`, "DELETE");
      setAddresses((previous) => {
        const remaining = previous?.filter((address) => address.id !== id);
        return previous?.some((address) => address.id === id && address.defaultAddress)
          ? remaining?.map((address, index) =>
              index === 0 ? { ...address, defaultAddress: true } : address,
            )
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
      setAddresses(await updateAccountData<SavedAddress[]>(`${prefix}/${id}/default`, "PUT"));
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
      {addresses?.length === 0 && <p>No saved addresses.</p>}
      {addresses?.map((address) => (
        <article
          key={address.id}
          className="rounded-xl border border-[#deded5] bg-[#fcfcf8] p-4 text-sm"
        >
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{address.name}</h2>
            {address.defaultAddress && (
              <span className="rounded-full bg-[#dce9c6] px-2 py-0.5 text-xs font-medium text-[#12342b]">
                Default
              </span>
            )}
          </div>
          <p>
            {address.address}, {address.city}, {address.state} {address.pincode}
          </p>
          <p>{address.phone}</p>
          <div className="mt-2 flex flex-wrap gap-4">
            <button
              type="button"
              disabled={busy}
              className="min-h-10 text-blue-800 underline"
              onClick={() =>
                setEditor({
                  id: address.id,
                  values: { ...address, phone: address.phone ?? "", state: address.state ?? "" },
                })
              }
            >
              Edit
            </button>
            <button
              type="button"
              disabled={busy}
              className="min-h-10 text-red-800 underline"
              onClick={() => setRemoving(address.id)}
            >
              Delete
            </button>
            {!address.defaultAddress && (
              <button
                type="button"
                disabled={busy}
                className="min-h-10 text-[#17463a] underline"
                onClick={() => void makeDefault(address.id)}
              >
                Set as default
              </button>
            )}
          </div>
          {removing === address.id && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span>Remove this saved address?</span>
              <button
                type="button"
                disabled={busy}
                className="min-h-11 font-semibold text-red-800"
                onClick={() => void deleteAddress(address.id)}
              >
                Confirm deletion
              </button>
              <button type="button" onClick={() => setRemoving(undefined)}>
                Keep address
              </button>
            </div>
          )}
        </article>
      ))}
      {addresses && !editor && (
        <button
          type="button"
          className={primaryClass}
          onClick={() => setEditor({ values: emptyAddress })}
        >
          Add address
        </button>
      )}
      {editor && (
        <form onSubmit={saveAddress} className="grid gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">
            {editor.id ? "Edit address" : "New delivery address"}
          </h2>
          {fields.map(({ key, label, maxLength, ...options }) => (
            <label
              key={key}
              className={`text-sm font-medium ${key === "address" ? "sm:col-span-2" : ""}`}
            >
              {label}
              <input
                required
                maxLength={maxLength}
                {...options}
                className={fieldClass}
                value={editor.values[key]}
                onChange={(event) =>
                  setEditor({ ...editor, values: { ...editor.values, [key]: event.target.value } })
                }
              />
            </label>
          ))}
          <div className="flex gap-3 sm:col-span-2">
            <button disabled={busy} className={primaryClass}>
              Save address
            </button>
            <button
              type="button"
              disabled={busy}
              className="min-h-11 px-3"
              onClick={() => setEditor(undefined)}
            >
              Close
            </button>
          </div>
        </form>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
