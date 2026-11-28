import { useState, type FormEvent } from "react";
import { updateAccountData } from "../services/orderService";
import OtpDialog, { type OtpChallenge } from "./OtpDialog";
import { securityButton } from "./SecurityFields";
import { MobileNumberInput } from "./ContactInputs";

export default function MobileSignIn({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [challenge, setChallenge] = useState<OtpChallenge>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const response = await updateAccountData<OtpChallenge>("/api/auth/mobile-login/request", "POST", values);
      setChallenge(response);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to request a sign-in code.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(values: Record<string, FormDataEntryValue>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await updateAccountData("/api/auth/mobile-login/confirm", "POST", { challengeId: challenge?.challengeId, ...values });
      await onSuccess();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in with this code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={requestCode} className="mt-5 space-y-3">
        <label className="block text-sm font-medium">Verified mobile number
          <MobileNumberInput />
        </label>
        <p className="text-sm text-slate-600">
          First time using mobile sign-in? Sign in with email and verify your number in Profile Settings.
        </p>
        <button type="submit" disabled={busy} className={securityButton}>{busy ? "Requesting…" : "Send sign-in code"}</button>
        {error && !challenge && <p role="alert" className="text-sm text-red-800">{error}</p>}
      </form>
      {challenge && <OtpDialog demoCode={challenge.demoCode} title="Sign in with your mobile" description="If this mobile number is verified on a ShopVerse account, a six-digit code will arrive by SMS."
        submitLabel="Verify and sign in" busy={busy} error={error} onSubmit={confirm}
        onClose={() => { setChallenge(undefined); setError(""); }} />}
    </>
  );
}
