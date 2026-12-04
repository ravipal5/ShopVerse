import type { Product } from "./productService";

export function isCatalogPage(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  return pathname === "/" && ["q", "category", "browse", "sort", "color", "min", "max"]
    .some((key) => Boolean(params.get(key)));
}

export function assistantPage(pathname: string, search: string, product?: Product) {
  if (isCatalogPage(pathname, search)) return { title: "Search and catalog", commands: [
    "Sort by price low to high", "Sort by highest rated", "Details of the first product", "Add the first product to cart", "Compare products",
  ] };
  if (/^\/products\/\d+$/.test(pathname)) {
    const category = product?.category.toLowerCase();
    const specific = category === "laptops" ? "What are the processor and battery specs?"
      : category === "smartphones" ? "What are the camera and storage specs?"
      : category === "sunglasses" ? "What does the listing say about the lenses?" : "Show product details";
    return { title: product?.name ?? "This product", commands: [
      specific, "Show customer reviews", "Add this product to cart", "Save this product to wishlist", "Buy this product",
    ] };
  }
  if (pathname === "/cart") return { title: "Your cart", commands: [
    "Summarize my cart", "Set cart item 1 quantity to 2", "Remove cart item 1", "Proceed to checkout",
  ] };
  if (pathname === "/checkout") return { title: "Checkout", commands: [
    "Summarize my cart", "Show my saved addresses", "Show payment settings", "Review checkout",
  ] };
  if (/^\/orders\/\d+/.test(pathname)) return { title: "This order", commands: [
    "Show this order's status", "View invoice", "Download invoice", "Cancel this order",
  ] };
  if (pathname === "/orders") return { title: "Order history", commands: [
    "Summarize my orders", "Show my latest order", "Browse products",
  ] };
  if (pathname === "/account/settings") return { title: "Account settings", commands: [
    "Change my email", "Change my mobile number", "Change my password", "Reset my password",
  ] };
  if (pathname === "/account/addresses") return { title: "Saved addresses", commands: [
    "List my saved addresses", "Set address 1 as default", "Add a delivery address",
  ] };
  if (pathname === "/account/payments") return { title: "Payment settings", commands: [
    "Show my payment preference", "Set cash on delivery as my payment preference", "Open checkout",
  ] };
  if (pathname === "/account/notifications") return { title: "Notification settings", commands: [
    "Show notification preferences", "Turn on order notifications", "Turn off recommendation notifications",
  ] };
  if (pathname === "/account/wishlist") return { title: "Wishlist", commands: [
    "Summarize my wishlist", "Add wishlist item 1 to cart", "Remove wishlist item 1",
  ] };
  if (pathname === "/account") return { title: "Your account", commands: [
    "Open account settings", "Open my orders", "Show my saved addresses", "Open my wishlist",
  ] };
  if (pathname === "/login") return { title: "Sign in", commands: ["Create an account", "Reset my password", "Browse products"] };
  if (pathname === "/register") return { title: "Create an account", commands: ["Sign in", "Reset my password", "Browse products"] };
  if (pathname === "/forgot-password") return { title: "Password recovery", commands: ["Sign in", "Create an account", "Browse products"] };
  if (pathname === "/qr-payment") return { title: "QR payment", commands: ["Check payment status", "Open my orders", "Open cart"] };
  if (pathname === "/admin") return { title: "Administration", commands: ["Open admin overview", "Open admin customers", "Open admin products", "Open admin orders"] };
  return { title: "ShopVerse", commands: [] };
}
