import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getAccountData, updateAccountData } from "../services/orderService";
import { NewPasswordFields, securityButton, securityInput } from "./SecurityFields";
import OtpDialog, { type OtpChallenge } from "./OtpDialog";
import { AccountEmailInput, MobileNumberInput } from "./ContactInputs";

type Settings = { email: string; mobile: string | null; emailOtpAvailable: boolean; smsOtpAvailable: boolean };

export default function AccountSecurity() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [settings, setSettings] = useState<Settings>();
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getAccountData<Settings>("/security", controller.signal).then(setSettings).catch((error: Error) => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, []);

  async function signInAgain(message: string) {
    await refreshUser();
    navigate("/login", { replace: true, state: { notice: message } });
  }

  async function refreshContacts() {
    const [updated] = await Promise.all([getAccountData<Settings>("/security"), refreshUser()]);
    setSettings(updated);
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.newPassword !== values.confirmation) {
      setPasswordMessage("The new passwords do not match.");
      return;
    }
    setPasswordMessage("");
    setBusy(true);
    try {
      await updateAccountData<void>("/api/account/security/password", "PUT", values);
      await signInAgain("Password updated. Sign in with your new password.");
    } catch (error) {
      setPasswordMessage(error instanceof Error ? error.message : "Unable to change the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="security-heading" className="mt-8 space-y-4 border-t border-[#deded5] pt-5">
      <h2 id="security-heading" className="text-lg font-semibold text-[#12342b]">Sign-in and security</h2>
      {!settings && <p role={loadError ? "alert" : "status"} className="text-sm">{loadError || "Loading security settings…"}</p>}
      {settings && <div className="grid gap-3 lg:grid-cols-2">
        <ContactChange contact="email" current={settings.email} available={settings.emailOtpAvailable}
          onSuccess={refreshContacts} />
        <ContactChange contact="mobile" current={settings.mobile} available={settings.smsOtpAvailable}
          onSuccess={refreshContacts} />
      </div>}
      <details className="rounded-xl border border-[#deded5] p-3 sm:p-4">
        <summary className="cursor-pointer font-semibold text-[#12342b]">Change password</summary>
        <form onSubmit={changePassword} className="mt-3 max-w-md space-y-3">
          <label className="block text-sm font-medium">Current password
            <input name="oldPassword" type="password" required autoComplete="current-password"
              maxLength={72} className={securityInput} />
          </label>
          <NewPasswordFields />
          <button type="submit" disabled={busy} className={securityButton}>{busy ? "Updating…" : "Update password"}</button>
          <Link to="/forgot-password" className="ml-3 inline-block text-sm font-medium text-[#17463a] underline">Forgot your current password?</Link>
          {passwordMessage && <p role="alert" className="text-sm text-red-800">{passwordMessage}</p>}
        </form>
      </details>
    </section>
  );
}

function ContactChange({ contact, current, available, onSuccess }: {
  contact: "email" | "mobile"; current: string | null; available: boolean; onSuccess: () => Promise<void>;
}) {
  const [challenge, setChallenge] = useState<OtpChallenge>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const label = contact === "email" ? "Email address" : "Mobile number";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !available) return;
    setBusy(true);
    setMessage("");
    setSuccess("");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const path = `/api/account/security/${contact}`;
    try {
      const next = await updateAccountData<OtpChallenge>(`${path}/request`, "POST", values);
      form.reset();
      setChallenge(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to verify contact.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(values: Record<string, FormDataEntryValue>) {
    if (!challenge || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await updateAccountData<void>(`/api/account/security/${contact}/confirm`, "POST", { challengeId: challenge.challengeId, code: values.code });
      setChallenge(undefined);
      setSuccess(`${label} updated.`);
      await onSuccess();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to verify contact.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-[#deded5] p-3 sm:p-4">
      <summary className="cursor-pointer font-semibold text-[#12342b]">{label}</summary>
      <p className="mt-2 break-all text-sm text-slate-700">{current || "No verified mobile number"}</p>
      {!available ? <p className="mt-2 text-sm text-slate-600">{contact === "email" ? "Email" : "SMS"} verification is unavailable.</p> : (
        <form onSubmit={submit} className="mt-3 space-y-3">
            <label className="block text-sm font-medium">New {label.toLowerCase()}
              {contact === "email" ? <AccountEmailInput name="email" required /> : <MobileNumberInput />}
            </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={securityButton}>
              {busy ? "Please wait…" : "Send code"}
            </button>
          </div>
          {message && !challenge && <p role="alert" className="text-sm text-red-800">{message}</p>}
          {success && <p role="status" className="text-sm text-[#17463a]">{success}</p>}
        </form>
      )}
      {challenge && <OtpDialog demoCode={challenge.demoCode} title={`Verify new ${label.toLowerCase()}`}
        description="Enter the six-digit code sent to your new contact."
        submitLabel="Verify and update" busy={busy} error={message}
        onClose={() => { setChallenge(undefined); setMessage(""); }} onSubmit={confirm} />}
    </details>
  );
}
