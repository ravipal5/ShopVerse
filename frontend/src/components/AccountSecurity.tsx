import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getAccountData, updateAccountData } from "../services/orderService";
import { NewPasswordFields, securityButton, securityInput } from "./SecurityFields";
import OtpDialog, { type OtpChallenge } from "./OtpDialog";
import { AccountEmailInput, MobileNumberInput } from "./ContactInputs";

type Settings = {
  email: string;
  mobile: string | null;
  mobileVerified: boolean;
  emailOtpAvailable: boolean;
  smsOtpAvailable: boolean;
};

export default function AccountSecurity() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [settings, setSettings] = useState<Settings>();
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getAccountData<Settings>("/security", controller.signal)
      .then(setSettings)
      .catch((error: Error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      });
    return () => controller.abort();
  }, []);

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
      await refreshUser();
      navigate("/login", {
        replace: true,
        state: { notice: "Password updated. Sign in with your new password." },
      });
    } catch (error) {
      setPasswordMessage(error instanceof Error ? error.message : "Unable to change the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="security-heading"
      className="mt-8 space-y-4 border-t border-[#deded5] pt-5"
    >
      <h2 id="security-heading" className="text-lg font-semibold text-[#12342b]">
        Sign-in and security
      </h2>
      {!settings && (
        <p role={loadError ? "alert" : "status"}>{loadError || "Loading security settings…"}</p>
      )}
      {settings && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <ContactChange contact="email" settings={settings} onSuccess={refreshContacts} />
          <ContactChange contact="mobile" settings={settings} onSuccess={refreshContacts} />
        </div>
      )}
      <details className="rounded-xl border border-[#deded5] p-3 sm:p-4">
        <summary className="cursor-pointer font-semibold text-[#12342b]">Change password</summary>
        <form onSubmit={changePassword} className="mt-3 max-w-md space-y-3">
          <label className="block text-sm font-medium">
            Current password
            <input
              name="oldPassword"
              type="password"
              required
              autoComplete="current-password"
              maxLength={72}
              className={securityInput}
            />
          </label>
          <NewPasswordFields />
          <button type="submit" disabled={busy} className={securityButton}>
            {busy ? "Updating…" : "Update password"}
          </button>
          <Link
            to="/forgot-password"
            className="ml-3 inline-block text-sm font-semibold text-[#17463a] underline"
          >
            Forgot your current password?
          </Link>
          {passwordMessage && (
            <p role="alert" className="text-sm text-red-800">
              {passwordMessage}
            </p>
          )}
        </form>
      </details>
    </section>
  );
}

function ContactChange({
  contact,
  settings,
  onSuccess,
}: {
  contact: "email" | "mobile";
  settings: Settings;
  onSuccess: () => Promise<void>;
}) {
  const current = contact === "email" ? settings.email : settings.mobile;
  const isMobile = contact === "mobile";
  const verifyExisting =
    isMobile && !!current && !settings.mobileVerified && settings.smsOtpAvailable;
  const available = isMobile
    ? settings.smsOtpAvailable || settings.emailOtpAvailable
    : settings.emailOtpAvailable;
  const [editing, setEditing] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [recoveryChannel, setRecoveryChannel] = useState<"EMAIL" | "SMS">("EMAIL");
  const [recoveryChallenge, setRecoveryChallenge] = useState<OtpChallenge>();
  const [challenge, setChallenge] = useState<OtpChallenge>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const label = isMobile ? "Mobile number" : "Email address";
  const buttonLabel = isMobile ? "Change mobile number" : "Change email";
  const path = `/api/account/security/${contact}`;

  function closeEditor() {
    setEditing(false);
    setRecovery(false);
    setRecoveryChallenge(undefined);
    setMessage("");
  }

  async function sendRecoveryCode() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      setRecoveryChallenge(
        await updateAccountData<OtpChallenge>(
          "/api/account/security/contact-authorization/request",
          "POST",
          { channel: recoveryChannel },
        ),
      );
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Unable to send a recovery code.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !available) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setMessage("");
    setSuccess("");
    try {
      setChallenge(
        await updateAccountData<OtpChallenge>(`${path}/request`, "POST", {
          [contact]: values[contact],
          ...(recovery
            ? {
                recoveryChallengeId: recoveryChallenge?.challengeId,
                recoveryCode: values.recoveryCode,
              }
            : { password: values.password }),
        }),
      );
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : "Unable to request the verification code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirm(values: Record<string, FormDataEntryValue>) {
    if (!challenge || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await updateAccountData<void>(`${path}/confirm`, "POST", {
        challengeId: challenge.challengeId,
        code: values.code,
      });
      const emailFallback = isMobile && challenge.deliveryChannel === "EMAIL";
      setChallenge(undefined);
      closeEditor();
      setSuccess(
        emailFallback
          ? "Mobile number saved. SMS verification is still pending."
          : `${label} verified and updated.`,
      );
      await onSuccess();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Unable to verify contact.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="space-y-3 rounded-xl border border-[#deded5] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-[#12342b]">{label}</h3>
          <p className="mt-1 break-all text-sm text-slate-700">
            {current || "No mobile number linked"}
          </p>
          {isMobile && current && (
            <span
              className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${settings.mobileVerified ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}
            >
              {settings.mobileVerified ? "Verified" : "Not verified"}
            </span>
          )}
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setSuccess("");
            }}
            className="min-h-10 rounded-lg border border-[#17463a] px-3 text-sm font-semibold text-[#17463a] hover:bg-[#f1f5ef]"
          >
            {buttonLabel}
          </button>
        )}
      </div>
      {!editing && success && (
        <p role="status" className="text-sm text-emerald-800">
          {success}
        </p>
      )}
      {editing && (
        <form onSubmit={submit} className="space-y-3 border-t border-[#deded5] pt-3">
          {isMobile && !settings.smsOtpAvailable && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              SMS service is unavailable. ShopVerse can send a code to your registered email to save
              the number. The new mobile number will remain unverified until an SMS code is
              confirmed.
            </p>
          )}
          {!available && (
            <p role="alert" className="text-sm text-rose-800">
              No verification channel is available.
            </p>
          )}
          {!recovery ? (
            <>
              <label className="block text-sm font-medium">
                Current password
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  maxLength={72}
                  className={securityInput}
                />
              </label>
              <button
                type="button"
                className="text-sm font-semibold text-[#17463a] underline"
                onClick={() => {
                  setRecovery(true);
                  setMessage("");
                }}
              >
                Forgot password? Verify by OTP instead
              </button>
            </>
          ) : (
            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              <p className="text-sm font-medium">Verify your existing account</p>
              <label className="block text-sm font-medium">
                Send code to
                <select
                  value={recoveryChannel}
                  disabled={busy || !!recoveryChallenge}
                  className={securityInput}
                  onChange={(event) =>
                    setRecoveryChannel(event.target.value === "SMS" ? "SMS" : "EMAIL")
                  }
                >
                  <option value="EMAIL" disabled={!settings.emailOtpAvailable}>
                    Current email
                  </option>
                  <option
                    value="SMS"
                    disabled={!settings.smsOtpAvailable || !settings.mobileVerified}
                  >
                    Verified mobile
                  </option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => void sendRecoveryCode()}
                disabled={
                  busy ||
                  (recoveryChannel === "EMAIL"
                    ? !settings.emailOtpAvailable
                    : !settings.smsOtpAvailable || !settings.mobileVerified)
                }
                className={securityButton}
              >
                {recoveryChallenge ? "Resend account code" : "Send account code"}
              </button>
              {recoveryChallenge && (
                <>
                  {recoveryChallenge.demoCode && (
                    <p className="text-sm">
                      Local demo code: <strong>{recoveryChallenge.demoCode}</strong>
                    </p>
                  )}
                  <label className="block text-sm font-medium">
                    Code sent to current contact
                    <input
                      name="recoveryCode"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      autoComplete="one-time-code"
                      className={securityInput}
                    />
                  </label>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setRecovery(false);
                  setRecoveryChallenge(undefined);
                  setMessage("");
                }}
                className="text-sm font-semibold text-[#17463a] underline"
              >
                Use current password
              </button>
            </div>
          )}
          <label className="block text-sm font-medium">
            {verifyExisting ? "Mobile number to verify or replace" : `New ${label.toLowerCase()}`}
            {isMobile ? (
              <MobileNumberInput defaultValue={verifyExisting ? (current ?? "") : ""} />
            ) : (
              <AccountEmailInput name="email" required />
            )}
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy || !available || (recovery && !recoveryChallenge)}
              className={securityButton}
            >
              {busy ? "Please wait…" : "Send verification code"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={closeEditor}
              className="min-h-11 px-3 text-sm font-medium"
            >
              Cancel
            </button>
          </div>
          {message && !challenge && (
            <p role="alert" className="text-sm text-red-800">
              {message}
            </p>
          )}
        </form>
      )}
      {challenge && (
        <OtpDialog
          demoCode={challenge.demoCode}
          title={`Verify ${label.toLowerCase()}`}
          description={
            isMobile && challenge.deliveryChannel === "EMAIL"
              ? "Enter the code sent to your registered email to authorize saving the mobile number."
              : `Enter the six-digit code sent to your ${isMobile ? "new mobile number" : "new email address"}.`
          }
          submitLabel="Verify and update"
          busy={busy}
          error={message}
          onClose={() => {
            setChallenge(undefined);
            setRecoveryChallenge(undefined);
            setMessage("");
          }}
          onSubmit={confirm}
        />
      )}
    </article>
  );
}
