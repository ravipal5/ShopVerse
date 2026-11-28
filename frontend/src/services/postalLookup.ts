type PostOffice = { District?: string; State?: string; DeliveryStatus?: string };
type PostalResult = { Status?: string; PostOffice?: PostOffice[] | null };

export async function lookupPostalLocation(pin: string, signal: AbortSignal) {
  const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("Postal lookup is unavailable.");
  const payload: PostalResult | PostalResult[] = await response.json();
  const result = Array.isArray(payload) ? payload[0] : payload;
  if (result?.Status !== "Success") return null;
  const offices = result.PostOffice ?? [];
  const office = offices.find((entry) => entry.DeliveryStatus === "Delivery" && entry.District && entry.State)
    ?? offices.find((entry) => entry.District && entry.State);
  return office?.District && office.State ? { city: office.District, state: office.State } : null;
}
