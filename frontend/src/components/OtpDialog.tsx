import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { CodeField, securityButton } from "./SecurityFields";

export type OtpChallenge = {
  challengeId: string;
  demoCode?: string;
  deliveryChannel?: "EMAIL" | "SMS";
};

type Props = {
  title: string;
  description: string;
  demoCode?: string;
  busy: boolean;
  error: string;
  submitLabel?: string;
  children?: ReactNode;
  onClose: () => void;
  onSubmit: (values: Record<string, FormDataEntryValue>) => Promise<void>;
};

export default function OtpDialog({
  title,
  description,
  demoCode,
  busy,
  error,
  submitLabel = "Verify code",
  children,
  onClose,
  onSubmit,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
    };
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) void onSubmit(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="otp-dialog-title"
      aria-describedby="otp-dialog-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border border-[#deded5] bg-white p-4 text-slate-950 shadow-xl backdrop:bg-slate-950/45 sm:p-5"
    >
      <h2 id="otp-dialog-title" className="text-lg font-semibold text-[#12342b]">
        {title}
      </h2>
      <p id="otp-dialog-description" className="mt-2 text-sm text-slate-600">
        {demoCode ? "Enter the local demo code below. It expires in 10 minutes." : description}
      </p>
      {demoCode && (
        <p className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-[#12342b]">
          <span>Local demo code</span>
          <code className="select-all text-lg font-semibold tracking-widest">{demoCode}</code>
        </p>
      )}
      <form onSubmit={submit} className="mt-4 space-y-3">
        <CodeField />
        {children}
        {error && (
          <p role="alert" className="text-sm text-red-800">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={securityButton}>
            {busy ? "Please wait…" : submitLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-11 px-3 text-sm font-semibold text-[#17463a]"
          >
            Close
          </button>
        </div>
      </form>
    </dialog>
  );
}
