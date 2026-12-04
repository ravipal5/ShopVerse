import { createInvoicePdf, downloadInvoicePdf, invoiceNumber } from "./invoicePdf";
import { formatOrderPrice, getAccountData, getOrderData, paymentMethodLabels, refreshOrderPayment,
  updateAccountData, type OrderDetails, type OrderSummary, type PaymentMethod, type SavedAddress } from "./orderService";

export type AssistantAccountCommand =
  | { kind: "orders" }
  | { kind: "addresses" }
  | { kind: "preferences" }
  | { kind: "payment-preference" }
  | { kind: "order" | "invoice" | "download" | "cancel" | "payment-status"; orderId?: number; latest?: boolean }
  | { kind: "default-address"; index: number }
  | { kind: "notify"; field: "orders" | "recommendations"; enabled: boolean }
  | { kind: "set-payment"; method: "CASH_ON_DELIVERY" | "RAZORPAY_TEST" };

export type AssistantAccountReply = { reply: string; invoice?: { blob: Blob; name: string; preview: boolean };
  cancelOrderId?: number; changed?: boolean };

export const cancellationReasons = {
  CHANGED_MY_MIND: "Changed my mind", WRONG_ITEM: "Wrong item", WRONG_ADDRESS: "Wrong address",
  DUPLICATE_ORDER: "Duplicate order", OTHER: "Other",
};
export type AssistantCancellationReason = keyof typeof cancellationReasons;

const orderLabel = (status: string) => status.toLowerCase().replaceAll("_", " ");

export function readAccountCommand(text: string, pathname: string): AssistantAccountCommand | undefined {
  const currentOrder = pathname.match(/^\/orders\/(\d+)/)?.[1];
  const explicitOrder = text.match(/\border\s*#?\s*(\d+)\b/)?.[1];
  const orderId = Number(explicitOrder ?? currentOrder) || undefined;
  const latest = /\b(?:latest|most recent)\b/.test(text);
  const address = text.match(/\b(?:set|make)\s+(?:my\s+)?address\s+(\d+)\s+(?:as\s+)?(?:the\s+)?default\b/);
  if (address) return { kind: "default-address", index: Number(address[1]) - 1 };
  const notifications = text.match(/\b(?:(turn)\s+(on|off)|(enable|disable))\s+(?:my\s+)?(order|recommendation)\s+notifications?\b/);
  if (notifications) return { kind: "notify", field: notifications[4] === "order" ? "orders" : "recommendations",
    enabled: notifications[2] === "on" || notifications[3] === "enable" };
  if (/\b(?:set|use)\s+(?:cash on delivery|razorpay test(?: mode)?)\s+(?:as\s+)?(?:my\s+)?(?:default\s+)?payment (?:method|preference)\b/.test(text)) {
    return { kind: "set-payment", method: text.includes("cash on delivery") ? "CASH_ON_DELIVERY" : "RAZORPAY_TEST" };
  }
  if (/\b(?:list|summarize)\b.*\b(?:saved )?addresses\b/.test(text)) return { kind: "addresses" };
  if (/\b(?:show|check|what)\b.*\bnotification preferences\b/.test(text)) return { kind: "preferences" };
  if (/\b(?:show|check|what)\b.*\bpayment preference\b/.test(text)) return { kind: "payment-preference" };
  if (/\b(?:view|show|download)\b.*\binvoice\b/.test(text)) return { kind: text.includes("download") ? "download" : "invoice", orderId, latest };
  if (/\bcancel\b.*\border\b/.test(text)) return { kind: "cancel", orderId, latest };
  if (/\b(?:check|refresh|show)\b.*\bpayment status\b/.test(text)) return { kind: "payment-status", orderId, latest };
  if (/\b(?:summarize|list)\b.*\borders\b/.test(text)) return { kind: "orders" };
  if ((orderId || latest) && /\border\b/.test(text) && /\b(?:status|track|show|details|latest)\b/.test(text)) {
    return { kind: "order", orderId, latest };
  }
}

type Preferences = { orderNotifications: boolean; recommendationNotifications: boolean; preferredPaymentMethod: PaymentMethod | null };

export async function runAccountCommand(command: AssistantAccountCommand, signal: AbortSignal): Promise<AssistantAccountReply> {
  if (command.kind === "addresses" || command.kind === "default-address") {
    const addresses = await getAccountData<SavedAddress[]>("/addresses", signal);
    if (command.kind === "addresses") return { reply: addresses.length
      ? addresses.map((address, index) => `${index + 1}. ${address.name} · ${[address.city, address.state].filter(Boolean).join(", ") || "Saved address"}${address.defaultAddress ? " · Default" : ""}`).join("\n")
      : "You have no saved addresses." };
    const address = addresses[command.index];
    if (!address) return { reply: "That address number isn’t available. Ask me to list your saved addresses." };
    if (address.defaultAddress) return { reply: `${address.name} is already your default address.` };
    await updateAccountData(`/api/account/addresses/${address.id}/default`, "PUT");
    return { reply: `Set address ${command.index + 1} (${address.name}) as your default.`, changed: true };
  }
  if (command.kind === "set-payment") {
    await updateAccountData("/api/account/payment-preference", "PUT", { method: command.method });
    return { reply: `Saved payment preference: ${paymentMethodLabels[command.method]}.`, changed: true };
  }
  if (command.kind === "preferences" || command.kind === "payment-preference" || command.kind === "notify") {
    const profile = await getAccountData<Preferences>("", signal);
    if (command.kind === "payment-preference") return {
      reply: profile.preferredPaymentMethod ? `Saved preference: ${paymentMethodLabels[profile.preferredPaymentMethod]}.` : "You have no saved payment preference.",
    };
    if (command.kind === "preferences") return { reply: `Order notifications: ${profile.orderNotifications ? "on" : "off"}. Recommendation notifications: ${profile.recommendationNotifications ? "on" : "off"}.` };
    const payload = { orders: profile.orderNotifications, recommendations: profile.recommendationNotifications, [command.field]: command.enabled };
    await updateAccountData("/api/account/notifications", "PUT", payload);
    return { reply: `${command.field === "orders" ? "Order" : "Recommendation"} notifications turned ${command.enabled ? "on" : "off"}.`, changed: true };
  }
  if (command.kind === "orders") {
    const orders = await getOrderData<OrderSummary[]>("", signal);
    return { reply: orders.length ? orders.slice(0, 5).map((order) => `Order #${order.id} · ${orderLabel(order.status)} · ${formatOrderPrice(order.totalAmount)}`).join("\n")
      : "You have no orders yet." };
  }
  if (!("orderId" in command)) return { reply: "I couldn’t identify this request." };
  let id = command.orderId;
  if (id == null && command.latest) {
    const orders = await getOrderData<OrderSummary[]>("", signal);
    id = orders[0]?.id;
  }
  if (id == null) return { reply: "Open an order or include its number, for example “View invoice for order 120.”" };
  let order = await getOrderData<OrderDetails>(`/${id}`, signal);
  if (command.kind === "cancel") {
    return order.canCancel ? { reply: `Choose a reason and confirm cancellation of order #${id}.`, cancelOrderId: id }
      : { reply: order.cancellationMessage || `Order #${id} cannot be cancelled.` };
  }
  if (command.kind === "payment-status" && order.status === "PENDING_PAYMENT" && order.paymentMethod === "RAZORPAY_TEST") {
    order = await refreshOrderPayment(id);
    return { reply: `Order #${id} · ${orderLabel(order.status)}.`, changed: true };
  }
  if (command.kind === "invoice" || command.kind === "download") {
    if (["PENDING_PAYMENT", "CANCELLED"].includes(order.status)) return { reply: "An invoice is unavailable for this order status." };
    const blob = await createInvoicePdf(order);
    const name = `${invoiceNumber(order.id)}.pdf`;
    if (command.kind === "download" && !signal.aborted) downloadInvoicePdf(blob, name);
    return { reply: `Invoice for order #${id}.`, invoice: { blob, name, preview: command.kind === "invoice" } };
  }
  return { reply: `Order #${id} · ${orderLabel(order.status)} · ${formatOrderPrice(order.totalAmount)}${order.shipmentLocation ? ` · Shipment location: ${order.shipmentLocation}` : ""}.` };
}
