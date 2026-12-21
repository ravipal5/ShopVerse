import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NewPasswordFields, securityButton, securityInput } from "../components/SecurityFields";
import { AccountEmailInput, MobileNumberInput } from "../components/ContactInputs";
import OtpDialog, { type OtpChallenge } from "../components/OtpDialog";
import { updateAccountData } from "../services/orderService";

export default function ForgotPassword() {
  const [channel, setChannel] = useState<"EMAIL" | "SMS">("EMAIL");
  const [challenge, setChallenge] = useState<OtpChallenge>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setError("");
    setBusy(true);
    try {
      const response = await updateAccountData<OtpChallenge>(
        "/api/auth/password-reset/request",
        "POST",
        { channel, ...values },
      );
      setChallenge(response);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reset the password.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(values: Record<string, FormDataEntryValue>) {
    if (busy) return;
    if (values.newPassword !== values.confirmation) {
      setError("The new passwords do not match.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await updateAccountData<void>("/api/auth/password-reset/confirm", "POST", {
        challengeId: challenge?.challengeId,
        ...values,
      });
      navigate("/login", {
        replace: true,
        state: { notice: "Password reset. Sign in with your new password." },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reset the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f8f8f3] px-4 py-10">
      <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-[#deded5] bg-white p-5 sm:p-8">
        <Link to="/login" className="text-sm font-semibold text-[#17463a] underline">
          Back to sign in
        </Link>
        <h1 className="text-2xl font-bold text-[#12342b]">Reset your password</h1>
        <p className="text-sm text-slate-600">
          Request a code using your registered email or previously verified mobile number.
        </p>
        <form onSubmit={submit} className="space-y-3" key={channel}>
          <label className="block text-sm font-medium">
            Send code by
            <select
              value={channel}
              onChange={(event) => setChannel(event.target.value === "SMS" ? "SMS" : "EMAIL")}
              className={securityInput}
            >
              <option value="EMAIL">Email</option>
              <option value="SMS">Mobile (SMS)</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            {channel === "EMAIL" ? "Registered email" : "Verified mobile number"}
            {channel === "EMAIL" ? (
              <AccountEmailInput name="identifier" required />
            ) : (
              <MobileNumberInput name="identifier" />
            )}
          </label>
          <button type="submit" disabled={busy} className={securityButton}>
            {busy ? "Please wait…" : "Send code"}
          </button>
          {error && !challenge && (
            <p role="alert" className="text-sm text-red-800">
              {error}
            </p>
          )}
        </form>
        {challenge && (
          <OtpDialog
            demoCode={challenge.demoCode}
            title="Verify your reset code"
            description={
              challenge.deliveryChannel === "EMAIL"
                ? "A six-digit code was sent to your registered email address."
                : "If the contact matches an account and delivery is available, a six-digit code will arrive. It expires in 10 minutes."
            }
            submitLabel="Reset password"
            busy={busy}
            error={error}
            onSubmit={confirm}
            onClose={() => {
              setChallenge(undefined);
              setError("");
            }}
          >
            <NewPasswordFields />
          </OtpDialog>
        )}
      </section>
    </main>
  );
}
