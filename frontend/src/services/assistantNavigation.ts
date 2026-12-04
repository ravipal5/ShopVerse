export type Destination = { to: string; label: string; note?: string };

const pages: [RegExp, Destination][] = [
  [/^(?:home|homepage|home page|storefront)$/, { to: "/", label: "Home" }],
  [/^(?:catalog|catalogue|all products|shop|browse products)$/, { to: "/?browse=1", label: "Catalog" }],
  [/^(?:(?:(?:my|shopping) )?(?:cart|basket)|what(?:'s| is) in my cart)$/, { to: "/cart", label: "Cart" }],
  [/^(?:checkout|check out|proceed to checkout|review checkout)$/, { to: "/checkout", label: "Checkout" }],
  [/^(?:my )?(?:orders|order history|past orders|order status|track(?: my)? order|invoices?|where is my order)$/, { to: "/orders", label: "My orders" }],
  [/^(?:my )?(?:wishlist|wish list|favorites|favourites)$/, { to: "/account/wishlist", label: "Wishlist" }],
  [/^(?:my )?(?:account|profile|account overview|account page)$/, { to: "/account", label: "Account" }],
  [/^(?:my )?(?:(?:account|profile|security) )?settings$/, { to: "/account/settings", label: "Account settings" }],
  [/^(?:my )?(?:saved |delivery |shipping )?(?:address|addresses|address book)$/, { to: "/account/addresses", label: "Saved addresses" }],
  [/^(?:my )?(?:saved |preferred )?(?:payment methods?|payments?|payment settings)$/, { to: "/account/payments", label: "Payment settings" }],
  [/^(?:my )?(?:notifications|notification settings|notification preferences)$/, { to: "/account/notifications", label: "Notification settings" }],
  [/^(?:login|log in|sign in)$/, { to: "/login", label: "Sign in" }],
  [/^(?:register|sign up|create an account)$/, { to: "/register", label: "Create account" }],
  [/^(?:forgot(?: my)? password|reset(?: my)? password|password recovery)$/, { to: "/forgot-password", label: "Password recovery" }],
];

export function assistantDestination(input: string): Destination | undefined {
  const text = input.trim().toLowerCase().replace(/[.?!]+$/, "").replace(/\s+/g, " ");
  const search = input.trim().match(/^(?:search for|search catalog for|search the catalog for)\s+(.+)/i);
  if (search) return { to: `/?${new URLSearchParams({ q: search[1].trim() })}`, label: "Search results" };

  const destination = text.replace(/^please /, "")
    .replace(/^(?:can you |could you )?(?:go to |take me to |navigate to |open |show me |show |view )/, "")
    .replace(/^the /, "").replace(/ please$/, "");
  const order = destination.match(/^(?:(?:track|view|show|open) )?(?:my )?order\s*#?\s*([1-9]\d{0,15})$/);
  if (order) return { to: `/orders/${order[1]}`, label: `Order #${order[1]}` };

  const direct = pages.find(([pattern]) => pattern.test(destination))?.[1];
  if (direct) return direct;
  const admin = destination.match(/^admin(?: dashboard| (overview|customers|products|orders))?$/);
  if (admin) return { to: admin[1] ? `/admin?view=${admin[1]}` : "/admin", label: "Admin Dashboard" };
  if (/^(?:(?:how (?:do|can) i|i want to) )?(?:change|update|verify|edit) (?:my )?(?:account )?(?:email(?: address)?|mobile(?: number)?|phone(?: number)?|password|name)(?: to .+)?$/.test(destination)) {
    return { to: "/account/settings", label: "Account settings", note: "Choose the field you want to update and complete its verification steps." };
  }
  if (/^(?:(?:how (?:do|can) i|i want to) )?(?:change|update|add|delete|remove|edit|set) (?:my |a |an |the )?(?:default |saved |delivery |shipping )?(?:address|addresses)$/.test(destination)) {
    return { to: "/account/addresses", label: "Saved addresses", note: "Pick an address to manage or choose Add address." };
  }
  if (/^(?:cancel|track|download invoice for|view invoice for) (?:my |the )?order(?:\s*#?\s*[1-9]\d{0,15})?$/.test(destination)) {
    const id = destination.match(/([1-9]\d{0,15})$/)?.[1];
    return { to: id ? `/orders/${id}` : "/orders", label: id ? `Order #${id}` : "My orders",
      note: "Choose an order to see its available actions and shipment status." };
  }
  if (/^(?:change|update|add|remove|edit) (?:my |the )?(?:saved |preferred )?payment (?:method|preference)$/.test(destination)) {
    return { to: "/account/payments", label: "Payment settings", note: "Review and save your payment preference there." };
  }
  if (/^(?:place (?:my |the )?order|pay (?:now|for (?:my |the )?order)|buy (?:it|this|now))$/.test(destination)) {
    return { to: "/checkout", label: "Checkout", note: "Review your cart, delivery address, and payment method before placing the order." };
  }
  if (/^(?:log me out|sign me out|log ?out|sign out|switch accounts?)$/.test(destination)) {
    return { to: "/account", label: "Account", note: "Use Log out on the account page. You can then sign in to another account." };
  }
}
