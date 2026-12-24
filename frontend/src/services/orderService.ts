const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

export type PaymentMethod =
  | "CASH_ON_DELIVERY"
  | "ONLINE_SIMULATION"
  | "RAZORPAY_TEST"
  | "CARD_SIMULATION"
  | "UPI_SIMULATION"
  | "QR_SIMULATION";

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  CASH_ON_DELIVERY: "Cash on delivery",
  RAZORPAY_TEST: "Razorpay Test Mode",
  ONLINE_SIMULATION: "Simulated online payment",
  CARD_SIMULATION: "Credit or debit card (demo)",
  UPI_SIMULATION: "UPI (demo)",
  QR_SIMULATION: "Scan and pay QR (demo)",
};

export const isSimulatedPayment = (method: PaymentMethod) => method.endsWith("_SIMULATION");

export interface DeliveryAddress {
  name: string;
  address: string;
  city: string;
  pincode: string;
  phone: string | null;
  state: string | null;
}

export interface SavedAddress extends DeliveryAddress {
  id: number;
  defaultAddress: boolean;
}

export interface OrderSummary {
  id: number;
  status: string;
  totalAmount: number;
  createdAt: string;
  deliveryCity?: string | null;
  deliveryState?: string | null;
  shipmentLocation?: string | null;
  products?: {
    id: number;
    productId?: number | null;
    name: string;
    quantity: number;
    image: string | null;
  }[];
}

export interface OrderDetails extends OrderSummary {
  email: string;
  delivery: DeliveryAddress;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  qrApprovalToken?: string | null;
  canCancel: boolean;
  cancellationMessage: string | null;
  cancellationReason: string | null;
  items: {
    productId?: number;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }[];
}

export async function refreshOrderPayment(id: number): Promise<OrderDetails> {
  return updateAccountData(`/api/orders/${id}/payment/refresh`, "POST");
}

export class AccountRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function updateAccountData<T>(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  payload?: unknown,
): Promise<T> {
  const csrf = await fetch(`${BASE_URL}/api/auth/csrf`, { credentials: "include" });
  if (!csrf.ok) throw new Error("Unable to verify your session. Please retry.");
  const { token } = await csrf.json();
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    credentials: "include",
    headers: { "X-XSRF-TOKEN": token, "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new AccountRequestError(
      error?.detail ??
        error?.message ??
        "Unable to complete this request. Check your details and try again.",
      response.status,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export async function getAccountData<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${BASE_URL}/api/account${path}`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Unable to load your account. Please try again.");
  return response.json();
}

export async function getOrderData<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${BASE_URL}/api/orders${path}`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (response.status === 404) throw new Error("Order not found.");
  if (!response.ok) throw new Error("Unable to load order information. Please try again.");
  return response.json();
}

export const formatOrderPrice = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount);
