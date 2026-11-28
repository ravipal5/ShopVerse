
import { useState } from "react";
import { Link } from "react-router-dom";

function Register() {
  const [message, setMessage] = useState("");
const [isError, setIsError] = useState(false);
const [isLoading, setIsLoading] = useState(false);

 
async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();

  const form = event.currentTarget;
  const formData = new FormData(form);

  const fullName = (formData.get("fullName") as string).trim();
  const email = (formData.get("email") as string).trim();
  const password = formData.get("password") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (password !== confirmPassword) {
    setIsError(true);
    setMessage("Passwords do not match.");
    return;
  }

  setIsLoading(true);
  setIsError(false);
  setMessage("");

  try {
    const baseUrl = import.meta.env.VITE_API_BASE_URL;
    const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`, {
      credentials: "include",
    });

    if (!csrfResponse.ok) {
      throw new Error("Unable to initialize secure registration. Please retry.");
    }

    const { token }: { token: string } = await csrfResponse.json();
    const response = await fetch(
      `${baseUrl}/api/auth/register`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-XSRF-TOKEN": token,
        },
        body: JSON.stringify({
          fullName,
          email,
          password,
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 403) {
        throw new Error("Security verification failed. Please retry registration.");
      }
      const data = await response.json().catch(() => null);
      throw new Error(
        data?.message || "Registration failed. Please try again."
      );
    }

    setIsError(false);
    setMessage("Account created successfully! You can now sign in.");
    form.reset();
  } catch (error) {
    setIsError(true);

    if (error instanceof TypeError) {
      setMessage("Cannot connect to the server. Check that the backend is running.");
    } else {
      setMessage(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again."
      );
    }
  } finally {
    setIsLoading(false);
  }
}


  return (
    <div className="min-h-screen bg-slate-50 px-4 py-12">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <Link to="/" className="text-2xl font-bold text-blue-700">
          ShopVerse
        </Link>

        <h1 className="mt-6 text-3xl font-bold text-slate-900">
          Create account
        </h1>

        <p className="mt-2 text-slate-600">
          Join ShopVerse to continue shopping.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="fullName"
              className="mb-2 block font-medium text-slate-700"
            >
              Full name
            </label>
            <input
              id="fullName"
              name="fullName"
              type="text"
              required
              autoComplete="name"
              placeholder="Enter your full name"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className="mb-2 block font-medium text-slate-700"
            >
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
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
              minLength={8}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="mb-2 block font-medium text-slate-700"
            >
              Confirm password
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
            />
          </div>

         
<button
  type="submit"
  disabled={isLoading}
  className="w-full rounded-lg bg-blue-700 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
>
  {isLoading ? "Creating Account..." : "Create Account"}
</button>

        </form>

       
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
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-blue-700 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Register;
