import { useState, type InputHTMLAttributes } from "react";
import { securityInput } from "./SecurityFields";

const emailDomain =
  "[^\\s@]+@(?:[gG][mM][aA][iI][lL]\\.[cC][oO][mM]|[oO][uU][tT][lL][oO][oO][kK]\\.[cC][oO][mM])";

type EmailProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "pattern" | "title" | "maxLength"
>;

export function AccountEmailInput(props: EmailProps) {
  return (
    <input
      className={securityInput}
      placeholder="you@gmail.com or you@outlook.com"
      autoComplete="email"
      {...props}
      type="email"
      maxLength={255}
      pattern={emailDomain}
      title="Use a Gmail or Outlook email address."
    />
  );
}

export function MobileNumberInput({
  name = "mobile",
  required = true,
  defaultValue = "",
}: {
  name?: string;
  required?: boolean;
  defaultValue?: string;
}) {
  const [value, setValue] = useState(
    defaultValue
      .replace(/^\+91/, "")
      .replace(/[^0-9]/g, "")
      .slice(0, 10),
  );
  return (
    <input
      name={name}
      type="tel"
      inputMode="numeric"
      autoComplete="tel-national"
      required={required}
      minLength={10}
      maxLength={10}
      pattern="[0-9]{10}"
      title="Enter exactly 10 digits."
      placeholder="10-digit mobile number"
      className={securityInput}
      value={value}
      onChange={(event) => setValue(event.target.value.replace(/[^0-9]/g, "").slice(0, 10))}
      onPaste={(event) => {
        event.preventDefault();
        const { selectionStart, selectionEnd } = event.currentTarget;
        const pasted = event.clipboardData
          .getData("text")
          .trim()
          .replace(/^\+91\s*/, "")
          .replace(/[^0-9]/g, "");
        const left = value.slice(0, selectionStart ?? value.length);
        const right = value.slice(selectionEnd ?? value.length);
        setValue((left + pasted + right).slice(0, 10));
      }}
    />
  );
}
