import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import Icon from "./Icon";
import ShopVerseLogo from "./ShopVerseLogo";
import ThemeToggle from "./ThemeToggle";

type HeaderProps = {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit?: () => void;
  onAssistant?: () => void;
  suggestions?: string[];
  onSearchSuggestion?: (value: string) => void;
};

const profileLinks = [
  { to: "/account", label: "Account overview", icon: "user" },
  { to: "/account/settings", label: "Profile settings", icon: "settings" },
  { to: "/orders", label: "My orders", icon: "orders" },
  { to: "/account/wishlist", label: "Wishlist", icon: "heart" },
  { to: "/account/addresses", label: "Saved addresses", icon: "pin" },
  { to: "/account/payments", label: "Saved payment methods", icon: "card" },
  { to: "/account/notifications", label: "Notification settings", icon: "bell" },
] as const;
const topAction =
  "min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium text-white hover:bg-white/10";
const menuAction =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-800 hover:bg-[#f2f3ed]";

export default function Header({
  searchTerm,
  onSearchChange,
  onSearchSubmit,
  onAssistant,
  suggestions,
  onSearchSuggestion,
}: HeaderProps) {
  const { cart, flushCart } = useCart();
  const { user, isLoading, logout } = useAuth();
  const profile = useRef<HTMLDetailsElement>(null);
  const togglePointer = useRef("");
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  function closeMenu() {
    if (profile.current) profile.current.open = false;
  }

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      const menu = profile.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target))
        menu.open = false;
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, []);

  async function handleLogout() {
    setLogoutError("");
    setLoggingOut(true);
    try {
      await flushCart();
      await logout();
      closeMenu();
    } catch {
      setLogoutError("Unable to log out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="relative z-30 bg-[#12342b] text-white">
      <div className="mx-auto grid max-w-[100rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-3 px-3 py-3 sm:px-6 lg:grid-cols-[auto_minmax(16rem,1fr)_auto] lg:gap-x-8 lg:py-4">
        <Link
          to="/"
          onClick={() => {
            if (searchTerm.trim()) onSearchSubmit?.();
          }}
          className="col-start-1 row-start-1 inline-flex w-fit min-w-0 items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl"
        >
          <ShopVerseLogo />
          ShopVerse
        </Link>

        <form
          role="search"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setShowSuggestions(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setShowSuggestions(false);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            setShowSuggestions(false);
            onSearchSubmit?.();
            document.getElementById("catalog-heading")?.scrollIntoView({ block: "start" });
          }}
          className="relative col-span-2 col-start-1 row-start-2 flex min-w-0 items-center rounded-lg bg-white p-1 text-slate-950 ring-1 ring-white/20 focus-within:ring-2 focus-within:ring-[#e2efad] lg:col-span-1 lg:col-start-2 lg:row-start-1"
        >
          <label className="sr-only" htmlFor="shop-search">
            Search products
          </label>
          <input
            id="shop-search"
            type="search"
            value={searchTerm}
            onFocus={() => setShowSuggestions(true)}
            onChange={(event) => {
              setShowSuggestions(true);
              onSearchChange(event.target.value);
            }}
            placeholder="Search products or categories"
            className="h-10 min-w-0 flex-1 rounded-md px-2.5 text-sm outline-none sm:px-4"
          />
          <button
            type="submit"
            aria-label="Search"
            className="inline-flex h-10 min-w-11 items-center justify-center gap-2 rounded-md bg-[#e2efad] px-2.5 text-sm font-semibold text-[#12342b] hover:bg-[#d3e592] sm:px-4"
          >
            <Icon name="search" className="size-4.5" />
            <span className="hidden sm:inline">Search</span>
          </button>
          {showSuggestions && Boolean(suggestions?.length) && (
            <ul
              aria-label="Search suggestions"
              className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-40 rounded-xl border border-[#dbe5dc] bg-white p-1.5 shadow-lg"
            >
              {suggestions?.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSuggestions(false);
                      onSearchSuggestion?.(suggestion);
                    }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-[#183e34] hover:bg-[#edf3ec]"
                  >
                    <Icon name="search" className="size-4" /> {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>

        <nav
          aria-label="Shop navigation"
          className="col-start-2 row-start-1 flex items-center gap-0.5 lg:col-start-3"
        >
          <ThemeToggle />
          {onAssistant && (
            <button
              type="button"
              onClick={onAssistant}
              aria-label="Open AI Assistant"
              className={`inline-flex ${topAction}`}
            >
              <ShopVerseLogo className="size-7" />
              <span className="hidden xl:inline">AI Assistant</span>
            </button>
          )}
          {!isLoading && (
            <details
              ref={profile}
              className="relative"
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") event.currentTarget.open = true;
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") event.currentTarget.open = false;
              }}
              onBlur={(event) => {
                if (
                  event.relatedTarget instanceof Node &&
                  !event.currentTarget.contains(event.relatedTarget)
                )
                  closeMenu();
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  closeMenu();
                  profile.current?.querySelector("summary")?.focus();
                }
              }}
            >
              <summary
                aria-label={user ? "Profile menu" : "Account menu"}
                onPointerDown={(event) => {
                  togglePointer.current = event.pointerType;
                }}
                onClick={(event) => {
                  if (event.detail > 0 && togglePointer.current === "mouse") {
                    event.preventDefault();
                    if (profile.current) profile.current.open = true;
                  }
                }}
                className={`inline-flex ${topAction} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
              >
                <Icon name="user" />
                <span className="hidden xl:inline">{user ? "Profile" : "Account"}</span>
                <Icon name="chevron" className="hidden size-3.5 sm:block" />
              </summary>
              <div className="absolute right-0 top-full z-30 w-[min(16rem,calc(100vw-3.75rem))] pt-2">
                <div className="rounded-xl border border-[#deded5] bg-white p-1.5 text-slate-950 shadow-xl">
                  {user ? (
                    <>
                      <div className="border-b border-slate-100 px-3 py-2">
                        <div className="truncate font-semibold">{user.fullName}</div>
                        <p className="truncate text-xs text-slate-600">{user.email}</p>
                      </div>
                      {profileLinks.map(({ to, label, icon }) => (
                        <Link key={to} to={to} onClick={closeMenu} className={menuAction}>
                          <Icon name={icon} className="size-4 shrink-0" />
                          {label}
                        </Link>
                      ))}
                      {user?.admin && (
                        <Link to="/admin" onClick={closeMenu} className={menuAction}>
                          <Icon name="dashboard" className="size-4" /> Admin dashboard
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        disabled={loggingOut}
                        className={menuAction}
                      >
                        <Icon name="logout" className="size-4 shrink-0" />
                        {loggingOut ? "Logging out…" : "Log out"}
                      </button>
                    </>
                  ) : (
                    <>
                      <Link to="/login" onClick={closeMenu} className={menuAction}>
                        <Icon name="user" className="size-4" />
                        Sign in
                      </Link>
                      <Link to="/register" onClick={closeMenu} className={menuAction}>
                        <Icon name="plus" className="size-4" />
                        Create account
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </details>
          )}
          <Link to="/cart" className={`inline-flex ${topAction}`}>
            <Icon name="cart" />
            <span className="sr-only xl:not-sr-only">Cart</span>
            <span className="rounded-full bg-[#e2efad] px-1.5 py-0.5 text-xs font-bold leading-none text-[#12342b]">
              {cartCount}
            </span>
          </Link>
        </nav>
      </div>
      {logoutError && (
        <p role="alert" className="px-3 pb-3 text-center text-sm text-white">
          {logoutError}
        </p>
      )}
    </header>
  );
}
