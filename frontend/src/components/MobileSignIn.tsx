import { useState, type FormEvent } from "react";
import { AccountRequestError, updateAccountData } from "../services/orderService";
import OtpDialog, { type OtpChallenge } from "./OtpDialog";
import { securityButton } from "./SecurityFields";
import { AccountEmailInput, MobileNumberInput } from "./ContactInputs";

export default function MobileSignIn({
  contact,
  onSuccess,
  onMissingAccount,
}: {
  contact: "email" | "mobile";
  onSuccess: () => Promise<void>;
  onMissingAccount: (mobile: string) => void;
}) {
  const [challenge, setChallenge] = useState<OtpChallenge>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [channel, setChannel] = useState<"SMS" | "EMAIL">("SMS");

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const response = await updateAccountData<OtpChallenge>(
        `/api/auth/${contact}-login/request`,
        "POST",
        contact === "email" || channel === "SMS" ? values : { ...values, channel },
      );
      setChallenge(response);
    } catch (cause) {
      if (cause instanceof AccountRequestError && cause.status === 404) {
        onMissingAccount(String(values[contact]));
        return;
      }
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
      await updateAccountData(`/api/auth/${contact}-login/confirm`, "POST", {
        challengeId: challenge?.challengeId,
        ...values,
      });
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
        {contact === "email" ? (
          <label className="block text-sm font-medium">
            Registered email
            <AccountEmailInput name="email" required />
          </label>
        ) : (
          <>
            <label className="block text-sm font-medium">
              Registered mobile number
              <MobileNumberInput />
            </label>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Receive code by</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  checked={channel === "SMS"}
                  onChange={() => setChannel("SMS")}
                />{" "}
                SMS
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  checked={channel === "EMAIL"}
                  onChange={() => setChannel("EMAIL")}
                />{" "}
                Registered email
              </label>
            </fieldset>
            <p className="text-sm text-slate-600">
              If SMS is unavailable, the code will be sent to your registered email. You can link or
              verify a mobile number in Profile Settings.
            </p>
          </>
        )}
        <button type="submit" disabled={busy} className={securityButton}>
          {busy ? "Requesting…" : "Send sign-in code"}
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
          title={contact === "email" ? "Sign in with your email" : "Sign in with your mobile"}
          description={
            (challenge.deliveryChannel ?? (contact === "email" ? "EMAIL" : channel)) === "SMS"
              ? "A six-digit code will arrive by SMS."
              : "A six-digit code will arrive at the email address linked to your account."
          }
          submitLabel="Verify and sign in"
          busy={busy}
          error={error}
          onSubmit={confirm}
          onClose={() => {
            setChallenge(undefined);
            setError("");
          }}
        />
      )}
    </>
  );
}
