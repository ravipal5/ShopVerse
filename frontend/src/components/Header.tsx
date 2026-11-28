
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";

type HeaderProps = {
  searchTerm: string;
  onSearchChange: (value: string) => void;
};

function Header({ searchTerm, onSearchChange }: HeaderProps) {
  const { cart } = useCart();
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();

  const [logoutError, setLogoutError] = useState("");

  const cartItemCount = cart.reduce(
    (total, item) => total + item.quantity,
    0
  );

  async function handleLogout() {
    setLogoutError("");

    try {
      await logout();
      navigate("/");
    } catch (error) {
      console.error("Logout failed:", error);
      setLogoutError("Unable to log out. Please try again.");
    }
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-6 py-4">
        <Link to="/" className="shrink-0 text-2xl font-bold text-blue-900">
          ShopVerse
        </Link>

        <form
          className="flex min-w-0 flex-1 overflow-hidden rounded-lg border border-slate-300"
          onSubmit={(event) => event.preventDefault()}
        >
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search products..."
            aria-label="Search products"
            className="min-w-0 flex-1 px-4 py-3 outline-none"
          />

          <button
            type="submit"
            className="bg-blue-900 px-5 font-medium text-white hover:bg-blue-800"
          >
            Search
          </button>
        </form>

        <nav className="flex shrink-0 items-center gap-4 text-sm font-medium text-slate-700">
          <a
            href="#categories"
            className="hidden hover:text-blue-900 lg:inline"
          >
            Categories
          </a>

          <Link to="/cart" className="whitespace-nowrap hover:text-blue-900">
            Cart ({cartItemCount})
          </Link>

          {!isLoading && user ? (
            <>
              <span
                className="hidden max-w-32 truncate text-blue-900 sm:inline"
                title={user.fullName}
              >
                Hi, {user.fullName}
              </span>

              <button
                type="button"
                onClick={handleLogout}
                className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 hover:border-blue-900 hover:text-blue-900"
              >
                Logout
              </button>
            </>
          ) : !isLoading ? (
            <>
              <Link
                to="/login"
                className="whitespace-nowrap hover:text-blue-900"
              >
                Login
              </Link>

              <Link
                to="/register"
                className="whitespace-nowrap rounded-lg bg-blue-900 px-3 py-2 text-white hover:bg-blue-800"
              >
                Register
              </Link>
            </>
          ) : null}
        </nav>
      </div>

      {logoutError && (
        <p role="alert" className="px-6 pb-3 text-right text-sm text-red-600">
          {logoutError}
        </p>
      )}
    </header>
  );
}

export default Header;
