import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getAccountData, updateAccountData } from "../services/orderService";
import type { Product } from "../services/productService";
import { useAuth } from "./AuthContext";

type SavedWishlist = { accountId: number; products: Product[] };
type WishlistValue = { products: Product[]; ids: Set<number>; loading: boolean; busy: boolean; toggle: (id: number) => Promise<boolean> };
const guestKey = "shopverse:guest-wishlist";
const WishlistContext = createContext<WishlistValue | undefined>(undefined);

function readGuest(): number[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(guestKey) ?? "[]");
    if (Array.isArray(ids)) return ids.filter((id): id is number => Number.isSafeInteger(id) && id > 0);
  } catch {
    // Guest favorites remain usable in memory.
  }
  return [];
}

function saveGuest(ids: number[]) {
  try {
    localStorage.setItem(guestKey, JSON.stringify(ids));
  } catch {
    // Guest favorites remain usable in memory.
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [guest, setGuest] = useState(readGuest);
  const [remote, setRemote] = useState<SavedWishlist>();
  const [problem, setProblem] = useState<{ accountId: number; text: string }>();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const guestRef = useRef(guest);
  const request = useRef<AbortController | null>(null);
  const mutation = useRef<AbortController | null>(null);

  useEffect(() => {
    if (userId == null) return;
    const controller = new AbortController();
    request.current = controller;
    async function load() {
      const adds = [...new Set([...guestRef.current, ...readGuest()])];
      try {
        const result = adds.length
          ? await updateAccountData<SavedWishlist>("/api/account/wishlist", "POST", { accountId: userId, adds, removes: [] })
          : await getAccountData<SavedWishlist>("/wishlist", controller.signal);
        if (controller.signal.aborted) return;
        if (result.accountId !== userId) throw new Error("Your sign-in session changed. Reload the wishlist.");
        setRemote(result);
        setBusy(false);
        setProblem(undefined);
        const merged = new Set(adds);
        const remaining = [...new Set([...guestRef.current, ...readGuest()])].filter((id) => !merged.has(id));
        guestRef.current = remaining;
        saveGuest(remaining);
        setGuest(remaining);
      } catch (cause) {
        if (!controller.signal.aborted && userId != null) setProblem({
          accountId: userId, text: cause instanceof Error ? cause.message : "Unable to load the wishlist.",
        });
      }
    }
    void load();
    return () => {
      controller.abort();
      request.current = null;
      mutation.current = null;
    };
  }, [retry, userId]);

  const products = remote?.accountId === userId ? remote?.products ?? [] : [];
  const ids = new Set(userId == null ? guest : products.map((product) => product.id));
  const error = problem?.accountId === userId ? problem?.text : undefined;
  const loading = isLoading || (userId != null && remote?.accountId !== userId && !error);

  async function toggle(productId: number) {
    if (loading) return false;
    if (userId == null) {
      const next = new Set(guestRef.current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      guestRef.current = [...next];
      saveGuest(guestRef.current);
      setGuest(guestRef.current);
      return true;
    }
    const controller = request.current;
    if (!controller || mutation.current || remote?.accountId !== userId) return false;
    mutation.current = controller;
    setBusy(true);
    setProblem(undefined);
    try {
      const selected = ids.has(productId);
      const result = await updateAccountData<SavedWishlist>("/api/account/wishlist", "POST", {
        accountId: userId, adds: selected ? [] : [productId], removes: selected ? [productId] : [],
      });
      if (controller.signal.aborted) return false;
      if (result.accountId !== userId) throw new Error("Your sign-in session changed. Reload the wishlist.");
      setRemote(result);
      return result.products.some((product) => product.id === productId) !== selected;
    } catch (cause) {
      if (!controller.signal.aborted) setProblem({
        accountId: userId, text: cause instanceof Error ? cause.message : "Unable to update the wishlist.",
      });
      return false;
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <WishlistContext.Provider value={{ products, ids, loading, busy: userId != null && busy, toggle }}>
      {error && <p role="alert" className="bg-rose-50 px-4 py-2 text-center text-sm text-rose-950">
        {error} <button type="button" className="font-semibold underline" onClick={() => setRetry((value) => value + 1)}>Reload wishlist</button>
      </p>}
      {children}
    </WishlistContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) throw new Error("useWishlist must be used within WishlistProvider");
  return context;
}
