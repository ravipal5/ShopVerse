import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import OtpDialog, { type OtpChallenge } from "../components/OtpDialog";
import { AccountEmailInput, MobileNumberInput } from "../components/ContactInputs";
import { securityButton, securityInput } from "../components/SecurityFields";
import { useAuth } from "../context/AuthContext";
import { updateAccountData } from "../services/orderService";
import ShopVerseLogo from "../components/ShopVerseLogo";

export default function Register() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const registration = useLocation().state as {
    email?: string;
    mobile?: string;
    notice?: string;
    from?: unknown;
  } | null;
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [challenge, setChallenge] = useState<OtpChallenge>();

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || created) return;
    const data = new FormData(event.currentTarget);
    const fullName = String(data.get("fullName") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const mobile = String(data.get("mobile") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (password !== data.get("confirmation")) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    let registered = false;
    try {
      await updateAccountData("/api/auth/register", "POST", { fullName, email, password });
      registered = true;
      setCreated(true);
      if (mobile) {
        await updateAccountData("/api/auth/login", "POST", { email, password });
        const result = await updateAccountData<OtpChallenge>(
          "/api/account/security/mobile/request",
          "POST",
          { mobile, password },
        );
        setChallenge(result);
      }
    } catch (cause) {
      if (registered) {
        setError(
          "Your account was created. Mobile verification could not start. You can verify it later in Profile settings.",
        );
      } else {
        setError(cause instanceof Error ? cause.message : "Unable to create your account.");
      }
    } finally {
      if (registered && mobile) await refreshUser();
      setBusy(false);
    }
  }

  async function verifyMobile(values: Record<string, FormDataEntryValue>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await updateAccountData<void>("/api/account/security/mobile/confirm", "POST", {
        challengeId: challenge?.challengeId,
        code: values.code,
      });
      await refreshUser();
      navigate("/", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to verify your mobile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f8f8f3] px-4 py-10">
      <section className="mx-auto max-w-md rounded-2xl border border-[#deded5] bg-white p-5 sm:p-8">
        <Link to="/" className="inline-flex items-center gap-2 text-lg font-bold text-[#12342b]">
          <ShopVerseLogo /> ShopVerse
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-[#12342b]">Create account</h1>
        {!created && registration?.notice && (
          <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {registration.notice}
          </p>
        )}
        {created ? (
          <div className="mt-4 space-y-3">
            <p role="status" className="font-medium text-[#17463a]">
              Your account was created.
            </p>
            {error && !challenge && (
              <p role="status" className="text-sm text-slate-700">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Link
                to="/"
                className="inline-flex min-h-11 items-center rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white"
              >
                Continue shopping
              </Link>
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[#17463a]"
              >
                Go to sign in
              </Link>
            </div>
          </div>
        ) : (
          <>
            <form onSubmit={signUp} className="mt-4 space-y-3">
              <label className="block text-sm font-medium">
                Full name
                <input
                  name="fullName"
                  required
                  maxLength={100}
                  autoComplete="name"
                  className={securityInput}
                />
              </label>
              <label className="block text-sm font-medium">
                Email address
                <AccountEmailInput name="email" required defaultValue={registration?.email} />
              </label>
              <label className="block text-sm font-medium">
                Mobile number <span className="font-normal text-slate-600">(optional)</span>
                <MobileNumberInput required={false} defaultValue={registration?.mobile} />
              </label>
              <label className="block text-sm font-medium">
                Password
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  className={securityInput}
                />
              </label>
              <label className="block text-sm font-medium">
                Confirm password
                <input
                  name="confirmation"
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  className={securityInput}
                />
              </label>
              <button type="submit" disabled={busy} className={securityButton}>
                {busy ? "Creating account…" : "Create account"}
              </button>
              {error && (
                <p role="alert" className="text-sm text-red-800">
                  {error}
                </p>
              )}
            </form>
            <p className="mt-4 text-sm text-slate-600">
              Already have an account?{" "}
              <Link to="/login" className="font-semibold text-[#17463a] underline">
                Sign in
              </Link>
            </p>
          </>
        )}
        {challenge && (
          <OtpDialog
            demoCode={challenge.demoCode}
            title="Verify your mobile number"
            description={
              challenge.deliveryChannel === "EMAIL"
                ? "Enter the code sent to your registered email to link this number. SMS verification of the number is still required."
                : "Enter the six-digit SMS code to link this number to your new ShopVerse account."
            }
            submitLabel="Verify mobile"
            busy={busy}
            error={error}
            onSubmit={verifyMobile}
            onClose={() => {
              setChallenge(undefined);
              setError("You can verify your mobile later in Profile settings.");
            }}
          />
        )}
      </section>
    </main>
  );
}
