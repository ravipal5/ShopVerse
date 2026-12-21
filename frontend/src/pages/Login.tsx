import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import MobileSignIn from "../components/MobileSignIn";
import { AccountEmailInput, MobileNumberInput } from "../components/ContactInputs";
import ShopVerseLogo from "../components/ShopVerseLogo";

function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  const previous = (
    location.state as {
      from?: { pathname: string; search?: string; hash?: string; state?: unknown };
    } | null
  )?.from;
  const notice = (location.state as { notice?: string } | null)?.notice;
  const from = previous
    ? `${previous.pathname}${previous.search ?? ""}${previous.hash ?? ""}`
    : "/";
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [contact, setContact] = useState<"email" | "mobile">("email");

  async function completeSignIn() {
    await refreshUser();
    navigate(from, { replace: true, state: previous?.state });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const identifier = String(new FormData(event.currentTarget).get(contact) ?? "").trim();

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
          [contact]: identifier,
          password,
        }),
      });

      const responseData = await loginResponse.json().catch(() => null);

      if (!loginResponse.ok) {
        setIsError(true);

        if (loginResponse.status === 404 && responseData?.code === "ACCOUNT_NOT_FOUND") {
          navigate("/register", {
            replace: true,
            state: { [contact]: identifier, notice: responseData.message, from: previous },
          });
          return;
        } else if (loginResponse.status === 401) {
          setMessage(
            contact === "email"
              ? "Invalid email or password."
              : "Invalid mobile number or password.",
          );
        } else if (loginResponse.status === 403) {
          setMessage(
            responseData?.message ?? "Security verification failed. Please refresh and try again.",
          );
        } else {
          setMessage(responseData?.message ?? "Login failed. Please try again.");
        }

        return;
      }
      await completeSignIn();
    } catch (error) {
      setIsError(true);
      setMessage(error instanceof Error ? error.message : "Unable to connect to the server.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <Link to="/" className="inline-flex items-center gap-2 text-2xl font-bold text-[#12342b]">
          <ShopVerseLogo /> ShopVerse
        </Link>

        <h1 className="mt-6 text-3xl font-bold text-slate-900">Welcome back</h1>

        <p className="mt-2 text-slate-600">Sign in to continue to your account.</p>
        {notice && (
          <p role="status" className="mt-3 text-sm text-green-800">
            {notice}
          </p>
        )}

        <div
          role="group"
          aria-label="Sign-in method"
          className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
        >
          <button
            type="button"
            aria-pressed={mode === "password"}
            onClick={() => {
              setMode("password");
              setMessage("");
            }}
            className={`min-h-11 rounded-lg px-2 text-sm font-medium ${mode === "password" ? "bg-white shadow-sm" : ""}`}
          >
            Login with password
          </button>
          <button
            type="button"
            aria-pressed={mode === "otp"}
            onClick={() => {
              setMode("otp");
              setMessage("");
            }}
            className={`min-h-11 rounded-lg px-2 text-sm font-medium ${mode === "otp" ? "bg-white shadow-sm" : ""}`}
          >
            Login with OTP
          </button>
        </div>
        <div role="radiogroup" aria-label="Sign-in contact" className="mt-4 flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="login-contact"
              checked={contact === "email"}
              onChange={() => {
                setContact("email");
                setMessage("");
              }}
              disabled={isLoading}
            />{" "}
            Email
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="login-contact"
              checked={contact === "mobile"}
              onChange={() => {
                setContact("mobile");
                setMessage("");
              }}
              disabled={isLoading}
            />{" "}
            Mobile number
          </label>
        </div>
        {mode === "otp" ? (
          <MobileSignIn
            key={contact}
            contact={contact}
            onSuccess={completeSignIn}
            onMissingAccount={(identifier) =>
              navigate("/register", {
                replace: true,
                state: {
                  [contact]: identifier,
                  notice: "No account found. Please create your account.",
                  from: previous,
                },
              })
            }
          />
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            {contact === "email" ? (
              <div>
                <label htmlFor="email" className="mb-2 block font-medium text-slate-700">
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
            ) : (
              <label className="block font-medium text-slate-700">
                Registered mobile number <MobileNumberInput />
              </label>
            )}

            <div>
              <label htmlFor="password" className="mb-2 block font-medium text-slate-700">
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
        <Link
          to="/forgot-password"
          className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline"
        >
          Forgot password?
        </Link>

        {message && (
          <p
            role="status"
            className={`mt-4 text-sm ${isError ? "text-red-600" : "text-green-700"}`}
          >
            {message}
          </p>
        )}

        <p className="mt-6 text-center text-slate-600">
          Don't have an account?{" "}
          <Link to="/register" className="font-semibold text-blue-700 hover:underline">
            Create account
          </Link>
        </p>
      </div>
    </main>
  );
}

export default Login;
