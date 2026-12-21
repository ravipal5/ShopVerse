import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { PaymentMethod } from "../services/orderService";

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2";
const cardInputClass =
  "mt-1 block w-full min-w-0 rounded-md border border-white/40 bg-[#30495b] px-2 py-1.5 text-sm text-white placeholder:text-slate-300 focus-visible:outline-2 focus-visible:outline-white";
const expiryPattern = /^(0[1-9]|1[0-2])\/[0-9]{2}$/;
type SavedDemoCard = { name: string; lastFour: string; expiry: string };
export type DemoCardHandle = { validateExpiry: () => boolean; save: () => void };

export default function PaymentDemoFields({
  method,
  userId,
  cardRef,
}: {
  method?: PaymentMethod;
  userId?: number;
  cardRef?: Ref<DemoCardHandle>;
}) {
  if (method === "UPI_SIMULATION") {
    return (
      <label className="block text-sm font-medium">
        UPI number
        <input
          className={inputClass}
          required
          type="tel"
          inputMode="numeric"
          maxLength={10}
          pattern="[0-9]{10}"
          title="Enter a 10-digit demo UPI number"
          placeholder="10-digit demo UPI number"
          autoComplete="off"
        />
      </label>
    );
  }
  return method === "CARD_SIMULATION" ? (
    <DemoCardFields
      key={userId}
      storageKey={userId == null ? undefined : `shopverse:demo-card:${userId}`}
      ref={cardRef}
    />
  ) : null;
}

function isExpired(expiry: string) {
  if (!expiryPattern.test(expiry)) return false;
  const month = Number(expiry.slice(0, 2));
  const year = 2000 + Number(expiry.slice(3));
  // The card remains valid until the first day after the expiry month.
  return new Date(year, month, 1).getTime() <= Date.now();
}

function expiryFeedback(value: string) {
  if (value.length >= 2 && !/^(0[1-9]|1[0-2])$/.test(value.slice(0, 2))) {
    return "Incorrect month. Enter 01–12.";
  }
  return isExpired(value) ? "This card has expired. Enter a valid expiry date." : "";
}

function expiryError(value: string) {
  return (
    expiryFeedback(value) ||
    (!expiryPattern.test(value) ? "Enter an expiry date in MM/YY format." : "")
  );
}

function readSavedCard(storageKey?: string): SavedDemoCard | undefined {
  if (!storageKey) return;
  try {
    const value = localStorage.getItem(storageKey);
    if (!value) return;
    const card: SavedDemoCard = JSON.parse(value);
    if (
      typeof card.name === "string" &&
      card.name.trim() &&
      card.name.length <= 80 &&
      typeof card.expiry === "string" &&
      expiryPattern.test(card.expiry) &&
      typeof card.lastFour === "string" &&
      /^[0-9]{4}$/.test(card.lastFour)
    )
      return card;
  } catch {
    // A missing or inaccessible saved card should leave checkout usable.
  }
}

function DemoCardFields({ storageKey, ref }: { storageKey?: string; ref?: Ref<DemoCardHandle> }) {
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [savedCard] = useState(() => readSavedCard(storageKey));
  const [useSaved, setUseSaved] = useState(false);
  const [saveCard, setSaveCard] = useState(false);
  const cvvField = useRef<HTMLInputElement>(null);
  const expiryField = useRef<HTMLInputElement>(null);
  const expiryFeedbackId = useId();
  const flipButton = useRef<HTMLButtonElement>(null);
  const savedNumber = useSaved && savedCard ? savedCard.lastFour : undefined;
  const lastFour = savedNumber ?? (number.length === 19 ? number.slice(-4) : "");
  const alreadySaved =
    savedCard?.lastFour === lastFour &&
    savedCard.name === name.trim() &&
    savedCard.expiry === expiry;
  const expiryMessage = expiryFeedback(expiry);

  useImperativeHandle(
    ref,
    () => ({
      validateExpiry() {
        const field = expiryField.current;
        if (!field) return false;
        field.setCustomValidity(expiryError(field.value));
        return field.reportValidity();
      },
      save() {
        if (
          !storageKey ||
          !saveCard ||
          alreadySaved ||
          !lastFour ||
          !name.trim() ||
          !expiryPattern.test(expiry) ||
          isExpired(expiry)
        )
          return;
        try {
          const card: SavedDemoCard = { name: name.trim(), lastFour, expiry };
          localStorage.setItem(storageKey, JSON.stringify(card));
        } catch {
          // Completing an order does not depend on access to browser storage.
        }
      },
    }),
    [alreadySaved, expiry, lastFour, name, saveCard, storageKey],
  );

  useEffect(() => {
    if (
      !name.trim() ||
      !lastFour ||
      !expiryPattern.test(expiry) ||
      isExpired(expiry) ||
      (cvvField.current?.value.length ?? 0) >= 3
    )
      return;
    const timeout = window.setTimeout(() => {
      setFlipped(true);
      cvvField.current?.focus();
    }, 150);
    return () => window.clearTimeout(timeout);
  }, [expiry, lastFour, name, number]);

  useEffect(() => {
    if (cvv.length < 3) return;
    const timeout = window.setTimeout(
      () => {
        if (document.activeElement === cvvField.current) flipButton.current?.focus();
        setFlipped(false);
      },
      cvv.length === 3 ? 800 : 0,
    );
    return () => window.clearTimeout(timeout);
  }, [cvv]);

  useEffect(() => {
    if (flipped) cvvField.current?.focus();
  }, [flipped]);

  function toggleSaved(checked: boolean) {
    if (!savedCard) return;
    const nextExpiry = checked ? savedCard.expiry : "";
    setUseSaved(checked);
    setName(checked ? savedCard.name : "");
    setNumber("");
    setExpiry(nextExpiry);
    setCvv("");
    setFlipped(false);
    expiryField.current?.setCustomValidity(nextExpiry ? expiryError(nextExpiry) : "");
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
      <p className="text-sm text-slate-700">Use any 16 demo digits and a sample CVV.</p>
      <div className="mx-auto max-w-[22rem]">
        <div className="aspect-[1.58] min-h-48 [perspective:900px]">
          <div
            className={`relative h-full rounded-2xl transition-transform duration-300 [transform-style:preserve-3d] motion-reduce:transition-none ${flipped ? "[transform:rotateY(180deg)]" : ""}`}
          >
            <div
              aria-hidden={flipped}
              className={`absolute inset-0 flex flex-col justify-between gap-2 overflow-hidden rounded-2xl bg-[#173d57] p-3 text-white shadow-md [backface-visibility:hidden] sm:p-4 ${flipped ? "invisible" : ""}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span>ShopVerse</span>
                <span className="text-slate-300">DEMO</span>
              </div>
              <label className="block text-sm font-medium">
                Card number
                <input
                  className={cardInputClass}
                  tabIndex={flipped ? -1 : 0}
                  required
                  inputMode="numeric"
                  value={savedNumber ? `•••• •••• •••• ${savedNumber}` : number}
                  readOnly={Boolean(savedNumber)}
                  placeholder="0000 0000 0000 0000"
                  onChange={(event) =>
                    setNumber(
                      (
                        event.target.value
                          .replace(/\D/g, "")
                          .slice(0, 16)
                          .match(/.{1,4}/g) ?? []
                      ).join(" "),
                    )
                  }
                  onFocus={() => setFlipped(false)}
                  onInvalid={() => setFlipped(false)}
                  pattern="([0-9]{4} ){3}[0-9]{4}"
                  maxLength={23}
                  title="Enter 16 demo digits"
                  autoComplete="off"
                />
              </label>
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem] gap-2">
                <label className="block text-sm font-medium">
                  Cardholder name
                  <input
                    className={cardInputClass}
                    tabIndex={flipped ? -1 : 0}
                    value={name}
                    placeholder="Name on card"
                    onChange={(event) => setName(event.target.value)}
                    onFocus={() => setFlipped(false)}
                    onInvalid={() => setFlipped(false)}
                    required
                    maxLength={80}
                    pattern={".*\\S.*"}
                    autoComplete="off"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Expiry date
                  <input
                    className={cardInputClass}
                    tabIndex={flipped ? -1 : 0}
                    ref={expiryField}
                    required
                    inputMode="numeric"
                    value={expiry}
                    onFocus={() => setFlipped(false)}
                    onInvalid={() => setFlipped(false)}
                    aria-invalid={Boolean(expiryMessage)}
                    aria-describedby={expiryMessage ? expiryFeedbackId : undefined}
                    onBlur={(event) =>
                      event.currentTarget.setCustomValidity(
                        event.currentTarget.value ? expiryError(event.currentTarget.value) : "",
                      )
                    }
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, "").slice(0, 4);
                      const formatted =
                        digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
                      setExpiry(formatted);
                      event.target.setCustomValidity(expiryFeedback(formatted));
                    }}
                    pattern="(0[1-9]|1[0-2])/[0-9]{2}"
                    placeholder="MM/YY"
                    maxLength={7}
                    autoComplete="off"
                  />
                </label>
              </div>
            </div>
            <div
              aria-hidden={!flipped}
              className={`absolute inset-0 overflow-hidden rounded-2xl bg-[#173d57] pt-5 text-white shadow-md [backface-visibility:hidden] [transform:rotateY(180deg)] ${flipped ? "" : "invisible"}`}
            >
              <div className="h-8 bg-slate-950/80 sm:h-10" />
              <label className="ml-auto mr-4 mt-3 block w-24 text-right text-xs font-semibold sm:mt-5">
                CVV
                <input
                  ref={cvvField}
                  required
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="[0-9]{3,4}"
                  title="Enter a 3- or 4-digit demo CVV"
                  autoComplete="off"
                  tabIndex={flipped ? 0 : -1}
                  value={cvv}
                  onChange={(event) => setCvv(event.target.value.replace(/\D/g, "").slice(0, 4))}
                  onFocus={() => setFlipped(true)}
                  onInvalid={() => setFlipped(true)}
                  className="mt-1 w-full rounded-md bg-white px-2 py-1.5 text-right text-sm text-slate-950"
                />
              </label>
            </div>
          </div>
        </div>
        {expiryMessage && (
          <p id={expiryFeedbackId} role="alert" className="mt-2 text-sm font-medium text-red-800">
            {expiryMessage}
          </p>
        )}
        <button
          ref={flipButton}
          type="button"
          aria-pressed={flipped}
          className="mt-1 min-h-10 text-sm font-semibold text-blue-900 underline"
          onClick={() => {
            if (flipped) setFlipped(false);
            else {
              setFlipped(true);
              cvvField.current?.focus();
            }
          }}
        >
          {flipped ? "Show card front" : "Enter CVV on card back"}
        </button>
      </div>
      {storageKey && (
        <div className="space-y-2 text-sm">
          {savedCard && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={useSaved}
                onChange={(event) => toggleSaved(event.target.checked)}
                className="mt-0.5"
              />
              Use last saved demo card ending in {savedCard.lastFour}
            </label>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={saveCard && !alreadySaved}
              disabled={alreadySaved}
              onChange={(event) => setSaveCard(event.target.checked)}
              className="mt-0.5"
            />
            {alreadySaved
              ? "This demo card is already saved"
              : "Save this demo card on this device"}
          </label>
          <p className="text-xs text-slate-600">
            Only the name, expiry, and last four digits are saved.
          </p>
        </div>
      )}
    </div>
  );
}
