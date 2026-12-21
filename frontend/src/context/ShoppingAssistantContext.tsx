import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import ShopVerseLogo from "../components/ShopVerseLogo";
import ThemeToggle from "../components/ThemeToggle";
import { recordShoppingSearch, type Product } from "../services/productService";
import type { ShoppingRequest } from "../services/shoppingRequest";
import { useAuth } from "./AuthContext";
import { isCatalogPage } from "../services/assistantPage";

const ProductFinder = lazy(() => import("../components/ProductFinder"));

const ShoppingAssistantContext = createContext<{
  openAssistant: () => void;
  recentIds: number[];
  rememberProducts: (matches: Product[], request?: ShoppingRequest) => void;
  publishSearchResults: (search: string, products: Product[]) => void;
} | null>(null);

function readRecentProducts(key: string): number[] | undefined {
  for (const storage of ["localStorage", "sessionStorage"] as const) {
    try {
      const value = window[storage].getItem(key);
      if (value == null) continue;
      const saved: unknown = JSON.parse(value);
      if (Array.isArray(saved)) return saved.filter((id): id is number => Number.isSafeInteger(id));
    } catch {
      // Try the older tab storage when browser storage is restricted or invalid.
    }
  }
}

export function ShoppingAssistantProvider({ children }: { children: ReactNode }) {
  const [openedOn, setOpenedOn] = useState<string>();
  const [loadedOn, setLoadedOn] = useState<string>();
  const [recent, setRecent] = useState<{ key: string; ids: number[] }>();
  const lastSearch = useRef<{ key: string; at: number }>(undefined);
  const searchResults = useRef<{ search: string; products: Product[] } | undefined>(undefined);
  const publishSearchResults = useCallback((search: string, products: Product[]) => {
    searchResults.current = { search, products };
  }, []);
  const { user } = useAuth();
  const { pathname, search, key: pageKey } = useLocation();
  useEffect(
    () => () => {
      setOpenedOn((opened) => (opened === pageKey ? undefined : opened));
    },
    [pageKey],
  );
  const key = `shopverse:discovery:${user?.id ?? "guest"}`;
  const recentIds = recent?.key === key ? recent.ids : (readRecentProducts(key) ?? []);
  const openAssistant = () => {
    setLoadedOn(pageKey);
    setOpenedOn(pageKey);
  };

  function rememberProducts(matches: Product[], request?: ShoppingRequest) {
    const category = request?.category || matches[0]?.category;
    if (user && request && category) {
      const activity = { ...request, category };
      const filters = Object.entries(request.filters ?? {})
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, values]) => [key, [...values].sort()]);
      const searchKey = JSON.stringify([
        user.id,
        category,
        request.query,
        request.budget,
        request.minimumPrice,
        filters,
      ]);
      const now = Date.now();
      if (lastSearch.current?.key !== searchKey || now - lastSearch.current.at > 30_000) {
        lastSearch.current = { key: searchKey, at: now };
        void recordShoppingSearch(user.id, activity);
      }
    }
    const newIds = matches
      .filter((product) => product.availableQuantity > 0)
      .slice(0, 4)
      .map((product) => product.id);
    if (!newIds.length) return;
    const ids = [...new Set([...newIds, ...(readRecentProducts(key) ?? []), ...recentIds])];
    setRecent({ key, ids });
    try {
      localStorage.setItem(key, JSON.stringify(ids));
    } catch {
      // Keep the shopper's picks in memory when browser storage is unavailable.
    }
  }

  return (
    <ShoppingAssistantContext.Provider
      value={{ openAssistant, recentIds, rememberProducts, publishSearchResults }}
    >
      {!["/", "/login", "/register"].includes(pathname) && (
        <header
          className={`border-b border-[#dce6dd] bg-[#12342b] text-white ${pathname === "/admin" && user?.admin ? "lg:hidden" : ""}`}
        >
          <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-2 px-3 font-bold tracking-tight sm:px-6">
            <Link to="/" className="flex items-center gap-2">
              <ShopVerseLogo /> ShopVerse
            </Link>
            <ThemeToggle />
          </div>
        </header>
      )}
      {["/login", "/register"].includes(pathname) && (
        <ThemeToggle className="absolute right-3 top-3 z-40 sm:right-5" />
      )}
      {children}
      {(pathname !== "/" || isCatalogPage(pathname, search)) && (
        <button
          type="button"
          aria-label="Open AI Assistant"
          onClick={openAssistant}
          className="fixed right-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-[#183e34] px-3 text-sm font-semibold text-white shadow-lg ring-2 ring-white hover:bg-[#245b4d] sm:right-5 sm:px-4"
        >
          <ShopVerseLogo className="size-7" />
          <span className="hidden sm:inline">AI Assistant</span>
        </button>
      )}
      {loadedOn === pageKey && (
        <Suspense
          fallback={
            <p
              role="status"
              className="fixed bottom-20 right-3 z-40 rounded-lg border border-[#dce6dd] bg-white px-4 py-3 shadow-lg"
            >
              Loading AI Assistant…
            </p>
          }
        >
          <ProductFinder
            key={`${key}:${pageKey}`}
            signedIn={!!user}
            open={openedOn === pageKey}
            searchResults={searchResults}
            onClose={() => setOpenedOn(undefined)}
            onMatches={rememberProducts}
          />
        </Suspense>
      )}
    </ShoppingAssistantContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useShoppingAssistant() {
  const assistant = useContext(ShoppingAssistantContext);
  if (!assistant) throw new Error("Shopping assistant provider is required.");
  return assistant;
}
