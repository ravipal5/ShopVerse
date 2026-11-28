export const securityInput = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3";
export const securityButton = "min-h-11 rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white disabled:opacity-45";

export function NewPasswordFields() {
  return (
    <>
      <label className="block text-sm font-medium">New password
        <input name="newPassword" type="password" required autoComplete="new-password"
          minLength={8} maxLength={72} className={securityInput} />
      </label>
      <label className="block text-sm font-medium">Re-enter new password
        <input name="confirmation" type="password" required autoComplete="new-password"
          minLength={8} maxLength={72} className={securityInput} />
      </label>
    </>
  );
}

export function CodeField() {
  return (
    <label className="block text-sm font-medium">Verification code
      <input name="code" type="text" required inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{6}" maxLength={6} className={securityInput} />
    </label>
  );
}
