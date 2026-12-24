import type { SavedAddress } from "./orderService";
import type { HomepagePlacement } from "./homepageMetrics";

export type OrderStatus =
  "PENDING_PAYMENT" | "PLACED" | "CONFIRMED" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export const statusLabels: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Payment pending",
  PLACED: "Placed",
  CONFIRMED: "Confirmed",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export type Customer = {
  id: number;
  name: string;
  email: string;
  mobile: string | null;
  mobileVerified: boolean;
  createdAt: string;
  administrator: boolean;
  suspended: boolean;
  orderNotifications: boolean;
  recommendationNotifications: boolean;
  preferredPaymentMethod: "CASH_ON_DELIVERY" | "RAZORPAY_TEST";
};

export type CatalogProduct = {
  id: number;
  name: string;
  category: string;
  price: number;
  availableQuantity: number;
};
export type AdminOrder = {
  id: number;
  customerId: number;
  customerName: string;
  createdAt: string;
  status: OrderStatus;
  totalAmount: number;
  deliveryCity: string | null;
  deliveryState: string | null;
  shipmentLocation: string | null;
  products: { name: string; quantity: number }[];
  statusChoices: OrderStatus[];
};
export type ChartPoint = { label: string; value: number };
export type DashboardData = {
  customers: Customer[];
  products: CatalogProduct[];
  orders: AdminOrder[];
  registrations: ChartPoint[];
  categories: ChartPoint[];
  onlineIds: number[];
};
export type CustomerDetails = { customer: Customer; addresses: SavedAddress[] };
export type HomepageMetric = {
  placement: HomepagePlacement;
  impressions: number;
  clicks: number;
  saves: number;
  cartAdds: number;
};
export type HomepageMetrics = {
  days: number;
  rows: HomepageMetric[];
  products: (HomepageMetric & { productId: number; name: string })[];
};

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

export async function getAdminData<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${baseUrl}/api/admin${path}`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (response.status === 403 || response.status === 401)
    throw new Error("Sign in with an administrator account.");
  if (!response.ok) throw new Error("Unable to load administration data. Try again.");
  return response.json();
}
