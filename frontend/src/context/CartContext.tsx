import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { maxProductQuantity, type Product } from "../services/productService";
import { getAccountData, getOrderData, updateAccountData, type OrderSummary } from "../services/orderService";
import { useAuth } from "./AuthContext";
import { reportRequestFailure } from "../services/errorTracking";

export interface CartItem {
  product: Product;
  quantity: number;
  unitIds: string[];
}

type PendingOrder = { id: number; unitIds: string[] };
type GuestCart = { items: CartItem[]; pending: (PendingOrder & { userId: number })[] };
type AccountCart = { accountId: number; items: CartItem[]; pending: PendingOrder[] };
type Addition = { id: string; productId: number };
type Session = { userId: number; controller: AbortController; tail: Promise<unknown>; cart?: AccountCart };

interface CartContextType {
  cart: CartItem[];
  availableForCheckout: CartItem[];
  pendingOrderId?: number;
  cartLoading: boolean;
  cartUnavailable: boolean;
  addToCart: (product: Product) => Promise<boolean>;
  updateQuantity: (productId: number, change: number) => Promise<boolean>;
  removeFromCart: (productId: number) => Promise<boolean>;
  refreshCart: () => Promise<boolean>;
  flushCart: () => Promise<void>;
}

const cartKey = "shopverse:cart:v1";
const emptyGuest: GuestCart = { items: [], pending: [] };
const CartContext = createContext<CartContextType | undefined>(undefined);

function readGuest(): GuestCart | undefined {
  try {
    const raw = localStorage.getItem(cartKey);
    if (!raw) return emptyGuest;
    const saved: GuestCart = JSON.parse(raw);
    if (!Array.isArray(saved.items) || !Array.isArray(saved.pending)) return;
    return {
      items: saved.items.filter((item) => Number.isSafeInteger(item?.product?.id) && Array.isArray(item.unitIds)
        && item.unitIds.length > 0 && item.quantity === item.unitIds.length),
      pending: saved.pending.filter((order) => Number.isSafeInteger(order?.id) && Number.isSafeInteger(order?.userId)
        && Array.isArray(order.unitIds)),
    };
  } catch {
    return undefined;
  }
}

function withoutUnits(items: CartItem[], ids: Set<string>) {
  if (!ids.size) return items;
  return items.flatMap((item) => {
    const unitIds = item.unitIds.filter((id) => !ids.has(id));
    return unitIds.length ? [{ ...item, quantity: unitIds.length, unitIds }] : [];
  });
}

function isCompleted(status?: string) {
  return status === "PLACED" || status === "CONFIRMED" || status === "SHIPPED" || status === "DELIVERED";
}

function mergeVisibleItems(accountItems: CartItem[], legacyItems: CartItem[]) {
  const grouped = new Map(accountItems.map((item) => [item.product.id, item]));
  for (const legacy of legacyItems) {
    const item = grouped.get(legacy.product.id);
    const unitIds = [...new Set([...(item?.unitIds ?? []), ...legacy.unitIds])];
    grouped.set(legacy.product.id, { product: item?.product ?? legacy.product, quantity: unitIds.length, unitIds });
  }
  return [...grouped.values()];
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [guest, setGuest] = useState(() => readGuest() ?? emptyGuest);
  const [account, setAccount] = useState<AccountCart>();
  const [problem, setProblem] = useState<{ accountId: number; message: string }>();
  const [retryingCart, setRetryingCart] = useState(false);
  const [guestSaveFailed, setGuestSaveFailed] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const guestRef = useRef(guest);
  const storageWritable = useRef(true);

  const updateGuest = useCallback((update: (previous: GuestCart) => GuestCart) => {
    const previous = (storageWritable.current ? readGuest() : undefined) ?? guestRef.current;
    const next = update(previous);
    guestRef.current = next;
    if (next !== previous && storageWritable.current) {
      try {
        localStorage.setItem(cartKey, JSON.stringify(next));
      } catch {
        storageWritable.current = false;
        setGuestSaveFailed(true);
      }
    }
    setGuest(next);
  }, []);

  const acceptCart = useCallback((session: Session, cart: AccountCart) => {
    if (cart.accountId !== session.userId) throw new Error("Your sign-in session changed. Sign in again to load your cart.");
    if (session.controller.signal.aborted) return;
    session.cart = cart;
    setAccount(cart);
  }, []);

  const changeCart = useCallback(async (session: Session, adds: Addition[], removes: string[]) => {
    const updated = await updateAccountData<AccountCart>("/api/account/cart", "POST",
      { accountId: session.userId, adds, removes });
    acceptCart(session, updated);
    return updated;
  }, [acceptCart]);

  const syncAccount = useCallback(async (session: Session) => {
    const signal = session.controller.signal;
    const currentGuest = (storageWritable.current ? readGuest() : undefined) ?? guestRef.current;
    const legacy = currentGuest.pending.filter((pending) => pending.userId === session.userId);
    // Older carts kept pending payment reservations in the browser.
    const statuses = legacy.length
      ? new Map((await getOrderData<OrderSummary[]>("", signal)).map((order) => [order.id, order.status])) : new Map<number, string>();
    const settled = legacy.filter((pending) => statuses.get(pending.id) !== "PENDING_PAYMENT");
    const settledIds = new Set(settled.map((pending) => pending.id));
    const purchased = new Set(settled.filter((pending) => isCompleted(statuses.get(pending.id))).flatMap((pending) => pending.unitIds));
    const blocked = new Set(currentGuest.pending.filter((pending) =>
      pending.userId !== session.userId || !settledIds.has(pending.id)).flatMap((pending) => pending.unitIds));
    const adds = currentGuest.items.flatMap((item) => item.unitIds
      .filter((id) => !purchased.has(id) && !blocked.has(id)).map((id) => ({ id, productId: item.product.id })));
    if (signal.aborted) return;
    if (adds.length) await changeCart(session, adds, []);
    else acceptCart(session, await getAccountData<AccountCart>("/cart", signal));
    if (signal.aborted) return;
    if (adds.length || settledIds.size) {
      const uploaded = new Set([...purchased, ...adds.map(({ id }) => id)]);
      updateGuest((previous) => ({
        items: withoutUnits(previous.items, uploaded),
        pending: previous.pending.filter((order) => order.userId !== session.userId || !settledIds.has(order.id)),
      }));
    }
  }, [acceptCart, changeCart, updateGuest]);

  const enqueue = useCallback((session: Session, task: () => Promise<boolean>,
    operation: "cart-sync" | "cart-update", failureMessage: string): Promise<boolean> => {
    const result = session.tail.then(async () => {
      if (session.controller.signal.aborted) return false;
      try {
        const ok = await task();
        if (session.controller.signal.aborted) return false;
        if (ok) setProblem(undefined);
        return ok;
      } catch (cause) {
        if (!session.controller.signal.aborted) {
          if (cause instanceof TypeError) reportRequestFailure(operation);
          setProblem({
            accountId: session.userId,
            message: cause instanceof Error && !(cause instanceof TypeError)
              ? `${failureMessage} ${cause.message}` : failureMessage,
          });
        }
        return false;
      }
    });
    session.tail = result;
    return result;
  }, []);

  const refreshSession = useCallback((session: Session) =>
    enqueue(session, async () => { await syncAccount(session); return true; }, "cart-sync",
      "Could not sync your saved cart. Retry to load your latest items."), [enqueue, syncAccount]);

  useEffect(() => {
    if (userId == null) return;
    const session: Session = { userId, controller: new AbortController(), tail: Promise.resolve() };
    sessionRef.current = session;
    const sync = () => void refreshSession(session);
    sync();
    window.addEventListener("focus", sync);
    const timer = window.setInterval(() => {
      if (session.cart?.pending.length || guestRef.current.pending.some((order) => order.userId === userId)) sync();
    }, 4000);
    return () => {
      session.controller.abort();
      sessionRef.current = null;
      window.removeEventListener("focus", sync);
      window.clearInterval(timer);
    };
  }, [refreshSession, userId]);

  useEffect(() => {
    function syncGuest(event: StorageEvent) {
      if (event.key === cartKey || event.key === null) updateGuest((value) => value);
    }
    window.addEventListener("storage", syncGuest);
    return () => window.removeEventListener("storage", syncGuest);
  }, [updateGuest]);

  const refreshCart = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return Promise.resolve(false);
    return refreshSession(session);
  }, [refreshSession]);

  async function retryCartSync() {
    setRetryingCart(true);
    try {
      await refreshCart();
    } finally {
      setRetryingCart(false);
    }
  }

  function retryGuestSave() {
    try {
      localStorage.setItem(cartKey, JSON.stringify(guestRef.current));
      storageWritable.current = true;
      setGuestSaveFailed(false);
    } catch {
      setGuestSaveFailed(true);
    }
  }

  async function flushCart() {
    const session = sessionRef.current;
    if (!session) return;
    let tail: Promise<unknown>;
    do {
      tail = session.tail;
      await tail;
    } while (tail !== session.tail);
  }

  function modifyAccount(operation: (session: Session) => Promise<boolean>) {
    const session = sessionRef.current;
    if (!session || session.userId !== userId) return Promise.resolve(false);
    return enqueue(session, async () => {
      if (!session.cart) await syncAccount(session);
      if (session.controller.signal.aborted || !session.cart) return false;
      return operation(session);
    }, "cart-update", "Could not apply the cart change. Reload your cart to check its current items.");
  }

  async function addToCart(product: Product) {
    const id = crypto.randomUUID();
    if (userId != null) {
      return modifyAccount(async (session) => {
        const cart = await changeCart(session, [{ id, productId: product.id }], []);
        const added = cart.items.some((item) => item.unitIds.includes(id));
        if (!added) throw new Error("The stock or quantity limit for this product has been reached.");
        return true;
      });
    }
    let added = false;
    updateGuest((previous) => {
      const item = previous.items.find((entry) => entry.product.id === product.id);
      if ((item?.quantity ?? 0) >= maxProductQuantity(product)) return previous;
      const unitIds = [...(item?.unitIds ?? []), id];
      const updated = { product, quantity: unitIds.length, unitIds };
      added = true;
      return { ...previous, items: item ? previous.items.map((entry) => entry === item ? updated : entry) : [...previous.items, updated] };
    });
    return added;
  }

  async function updateQuantity(productId: number, change: number) {
    if (userId != null) {
      return modifyAccount(async (session) => {
        const item = session.cart?.items.find((entry) => entry.product.id === productId);
        if (!item || !change) return false;
        const count = Math.min(Math.abs(change), 5);
        const adds = change > 0 ? Array.from({ length: count }, () => ({ id: crypto.randomUUID(), productId })) : [];
        const removes = change < 0 ? item.unitIds.slice(-count) : [];
        const updated = await changeCart(session, adds, removes);
        return (updated.items.find((entry) => entry.product.id === productId)?.quantity ?? 0)
          === Math.max(0, item.quantity + change);
      });
    }
    let applied = false;
    updateGuest((previous) => ({
      ...previous,
      items: previous.items.flatMap((item) => {
        if (item.product.id !== productId) return [item];
        const quantity = change > 0 ? Math.max(item.quantity, Math.min(item.quantity + change, maxProductQuantity(item.product)))
          : Math.max(0, item.quantity + change);
        applied = quantity === Math.max(0, item.quantity + change);
        const unitIds = item.unitIds.slice(0, quantity);
        while (unitIds.length < quantity) unitIds.push(crypto.randomUUID());
        return quantity > 0 ? [{ ...item, quantity, unitIds }] : [];
      }),
    }));
    return applied;
  }

  async function removeFromCart(productId: number) {
    if (userId != null) {
      return modifyAccount(async (session) => {
        const item = session.cart?.items.find((entry) => entry.product.id === productId);
        if (!item) return false;
        const updated = await changeCart(session, [], item.unitIds);
        return !updated.items.some((entry) => entry.product.id === productId);
      });
    } else {
      const reserved = new Set(guest.pending.flatMap((order) => order.unitIds));
      updateGuest((previous) => ({
        ...previous,
        items: withoutUnits(previous.items, new Set(previous.items.find((item) => item.product.id === productId)
          ?.unitIds.filter((id) => !reserved.has(id)))),
      }));
      return true;
    }
  }

  const signedIn = userId != null;
  const saved = signedIn && account?.accountId === userId ? account : undefined;
  const legacyPending = guest.pending.filter((order) => order.userId === userId);
  const reserved = new Set(guest.pending.flatMap((order) => order.unitIds));
  const legacyIds = new Set(legacyPending.flatMap((order) => order.unitIds));
  const legacyItems = guest.items.flatMap((item) => {
    const unitIds = item.unitIds.filter((id) => legacyIds.has(id));
    return unitIds.length ? [{ ...item, quantity: unitIds.length, unitIds }] : [];
  });
  const cart = signedIn ? mergeVisibleItems(saved?.items ?? [], legacyItems) : withoutUnits(guest.items, reserved);
  const pending = [...(saved?.pending ?? []), ...legacyPending];
  const error = problem?.accountId === userId ? problem?.message : undefined;
  const cartUnavailable = signedIn && !saved && Boolean(error);
  const cartLoading = isLoading || (signedIn && !saved && !cartUnavailable);

  return (
    <CartContext.Provider value={{
      cart, availableForCheckout: withoutUnits(cart, new Set(pending.flatMap((order) => order.unitIds))),
      pendingOrderId: pending[0]?.id, cartLoading, cartUnavailable,
      addToCart, updateQuantity, removeFromCart, refreshCart, flushCart,
    }}>
      {error && (
        <p role="alert" className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-950">
          {error} <button type="button" onClick={() => void retryCartSync()} disabled={retryingCart}
            className="font-semibold underline disabled:opacity-60">{retryingCart ? "Reloading cart…" : "Reload cart"}</button>
        </p>
      )}
      {guestSaveFailed && (
        <p role="alert" className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-950">
          Could not save your guest cart on this device. Keep this page open while you retry.{" "}
          <button type="button" onClick={retryGuestSave} className="font-semibold underline">Retry saving cart</button>
        </p>
      )}
      {children}
    </CartContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}
