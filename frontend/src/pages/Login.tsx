
import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import MobileSignIn from "../components/MobileSignIn";
import { AccountEmailInput } from "../components/ContactInputs";
import ShopVerseLogo from "../components/ShopVerseLogo";


function Login() {
  const navigate = useNavigate();
const location = useLocation();

  const previous = (location.state as {
    from?: { pathname: string; search?: string; hash?: string; state?: unknown };
  } | null)?.from;
  const notice = (location.state as { notice?: string } | null)?.notice;
  const from = previous ? `${previous.pathname}${previous.search ?? ""}${previous.hash ?? ""}` : "/";
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [mode, setMode] = useState<"email" | "mobile">("email");

  async function completeSignIn() {
    await refreshUser();
    navigate(from, { replace: true, state: previous?.state });
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setMessage("");
    setIsError(false);
    setIsLoading(true);

    const baseUrl = import.meta.env.VITE_API_BASE_URL;

    try {
      // Step 1: Obtain a CSRF token.
      const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`, {
        credentials: "include",
      });

      if (!csrfResponse.ok) {
        throw new Error("Unable to initialize secure login. Please retry.");
      }

      const csrfData: { token: string } = await csrfResponse.json();

      // Step 2: Submit the login request with the CSRF token.
      const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-XSRF-TOKEN": csrfData.token,
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const responseData = await loginResponse.json().catch(() => null);

      if (!loginResponse.ok) {
        setIsError(true);

        if (loginResponse.status === 401) {
          setMessage("Invalid email or password.");
        } else if (loginResponse.status === 403) {
          setMessage("Security verification failed. Please refresh and try again.");
        } else {
          setMessage(
            responseData?.message ?? "Login failed. Please try again."
          );
        }

        return;
      }
      await completeSignIn();
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to connect to the server."
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-12">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <Link to="/" className="inline-flex items-center gap-2 text-2xl font-bold text-[#12342b]">
          <ShopVerseLogo /> ShopVerse
        </Link>

        <h1 className="mt-6 text-3xl font-bold text-slate-900">
          Welcome back
        </h1>

        <p className="mt-2 text-slate-600">
          Sign in to continue to your account.
        </p>
        {notice && <p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}

        <div aria-label="Sign-in method" className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <button type="button" aria-pressed={mode === "email"}
            onClick={() => { setMode("email"); setMessage(""); }}
            className={`min-h-11 rounded-lg px-2 text-sm font-medium ${mode === "email" ? "bg-white shadow-sm" : ""}`}>Email and password</button>
          <button type="button" aria-pressed={mode === "mobile"}
            onClick={() => { setMode("mobile"); setMessage(""); }}
            className={`min-h-11 rounded-lg px-2 text-sm font-medium ${mode === "mobile" ? "bg-white shadow-sm" : ""}`}>Mobile code</button>
        </div>
        {mode === "mobile" ? <MobileSignIn onSuccess={completeSignIn} /> : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="email"
              className="mb-2 block font-medium text-slate-700"
            >
              Email address
            </label>

            <AccountEmailInput
              id="email"
              name="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block font-medium text-slate-700"
            >
              Password
            </label>

            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-blue-700 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? "Signing in..." : "Sign In"}
          </button>
        </form>
        )}
        <Link to="/forgot-password" className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">
          Forgot password?
        </Link>

        {message && (
          <p
            role="status"
            className={`mt-4 text-sm ${
              isError ? "text-red-600" : "text-green-700"
            }`}
          >
            {message}
          </p>
        )}

        <p className="mt-6 text-center text-slate-600">
          Don't have an account?{" "}
          <Link
            to="/register"
            className="font-semibold text-blue-700 hover:underline"
          >
            Create account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Login;
