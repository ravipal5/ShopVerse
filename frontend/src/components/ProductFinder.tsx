import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  answerProductQuestion,
  findProductMatches,
  getProductById,
  getProductDetailData,
  getProducts,
  interpretShoppingRequest,
  type Product,
  type ProductAnswer,
  type ProductMatch,
  type ProductReviewFeed,
} from "../services/productService";
import { readShoppingRequest, type ShoppingRequest } from "../services/shoppingRequest";
import { assistantDestination, type Destination } from "../services/assistantNavigation";
import { comparablePrice, normalizeCatalogQuery } from "../services/catalogSearch";
import {
  namedProduct,
  normalizeAssistantCommand,
  partialProductMatches,
  requestedPosition,
  requestedSort,
  shorthandAddPosition,
} from "../services/assistantActions";
import {
  knownProductResearch,
  productSourceSearch,
  researchProduct,
  type ProductResearch,
} from "../services/productResearch";
import { assistantPage, isCatalogPage } from "../services/assistantPage";
import {
  cancellationReasons,
  readAccountCommand,
  runAccountCommand,
  type AssistantAccountReply,
  type AssistantCancellationReason,
} from "../services/assistantAccountActions";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { formatOrderPrice, updateAccountData } from "../services/orderService";
import Icon from "./Icon";
import ShopVerseLogo from "./ShopVerseLogo";

type Turn = {
  message: string;
  request?: ShoppingRequest;
  results?: ProductMatch[];
  failed?: boolean;
  suggestions?: string[];
  comparison?: { product: Product; research?: ProductResearch }[];
  destination?: Destination;
  reply?: string;
  product?: Product;
  research?: ProductResearch;
  aiAnswer?: ProductAnswer;
  lookingUp?: boolean;
  aiUnavailable?: boolean;
  reviews?: ProductReviewFeed;
  invoice?: AssistantAccountReply["invoice"];
  cancelOrderId?: number;
};
const productSuggestions = [
  "Sunglasses under ₹2,500",
  "Black sunglasses",
  "Phone with face unlock under ₹80,000",
  "Laptop under ₹80,000",
];
const pageSuggestions = [
  "Open my cart",
  "Open my orders",
  "Open my wishlist",
  "Show payment settings",
  "Open account settings",
];

function ChatInvoice({ invoice }: { invoice: NonNullable<Turn["invoice"]> }) {
  const attach = useCallback(
    (element: HTMLAnchorElement | HTMLIFrameElement | null) => {
      if (!element) return;
      const url = URL.createObjectURL(invoice.blob);
      if (element instanceof HTMLIFrameElement) element.src = url;
      else element.href = url;
      return () => URL.revokeObjectURL(url);
    },
    [invoice.blob],
  );
  return (
    <div className="space-y-2">
      <a ref={attach} download={invoice.name} className="font-semibold text-[#255649] underline">
        Download PDF
      </a>
      {invoice.preview && (
        <iframe
          ref={attach}
          title={invoice.name}
          className="h-64 w-full rounded-lg border border-[#dbe6dc]"
        />
      )}
    </div>
  );
}

export default function ProductFinder({
  signedIn,
  open,
  onClose,
  onMatches,
  searchResults,
}: {
  signedIn: boolean;
  open: boolean;
  onClose: () => void;
  onMatches: (products: Product[], request?: ShoppingRequest) => void;
  searchResults: RefObject<{ search: string; products: Product[] } | undefined>;
}) {
  const [message, setMessage] = useState("");
  const [comparisonSelection, setComparisonSelection] = useState<Product[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [personalize, setPersonalize] = useState(false);
  const [cartProduct, setCartProduct] = useState<number>();
  const [cartNotice, setCartNotice] = useState("");
  const [pageProduct, setPageProduct] = useState<Product>();
  const [pendingCancellation, setPendingCancellation] = useState<number>();
  const [cancelReason, setCancelReason] = useState<AssistantCancellationReason>("CHANGED_MY_MIND");
  const { cart, addToCart, updateQuantity, removeFromCart, availableForCheckout } = useCart();
  const wishlist = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();
  const pageProductId = Number(location.pathname.match(/^\/products\/(\d+)$/)?.[1]);
  const onSearch = isCatalogPage(location.pathname, location.search);
  const page = assistantPage(
    location.pathname,
    location.search,
    pageProduct?.id === pageProductId ? pageProduct : undefined,
  );
  const pageCommands = page.commands.length ? page.commands : pageSuggestions;
  const catalog = useRef<Product[] | undefined>(undefined);
  const activeRequest = useRef<AbortController | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const draft = normalizeCatalogQuery(message);
  const productOptions = productSuggestions.filter((option) =>
    normalizeCatalogQuery(option).includes(draft),
  );
  const pageOptions = pageCommands.filter((option) =>
    normalizeCatalogQuery(option).includes(draft),
  );

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (!open || !Number.isSafeInteger(pageProductId)) return;
    const controller = new AbortController();
    getProductById(pageProductId, controller.signal)
      .then((product) => {
        if (!controller.signal.aborted) setPageProduct(product);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, pageProductId]);
  useEffect(() => {
    if (thread.current && turns.length) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns]);

  async function loadCatalog() {
    if (!catalog.current) catalog.current = await getProducts();
    return catalog.current;
  }

  async function pageAction(
    input: string,
    text: string,
    kind: "add" | "buy" | "info" | "open" | "save" | "unsave",
    addBeforeBuy: boolean,
  ) {
    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;
    const turn: Turn = { message: input.trim() };
    const finish = (result: Partial<Turn>) => {
      if (!controller.signal.aborted)
        setTurns((previous) =>
          previous.map((entry) => (entry === turn ? { ...entry, ...result } : entry)),
        );
    };
    setTurns((previous) => [...previous, turn]);
    setBusy(true);
    try {
      const shorthand = kind === "add" ? shorthandAddPosition(text) : undefined;
      const position = shorthand ?? requestedPosition(text);
      const chatMatches =
        turns.findLast((entry) => entry.results)?.results?.map(({ product }) => product) ?? [];
      const currentResults =
        onSearch && searchResults.current?.search === location.search
          ? searchResults.current.products
          : [];
      const useChat = /\b(?:chat|your (?:match|result)|recommendation)\b/.test(text);
      const context = /\bcart item\b/.test(text)
        ? cart.map((item) => item.product)
        : location.pathname === "/account/wishlist" || /\bwishlist item\b/.test(text)
          ? wishlist.products
          : onSearch && !useChat && !(shorthand != null && chatMatches.length)
            ? currentResults
            : chatMatches;
      const lastDiscussed = turns.findLast((entry) => entry.product)?.product;
      const explicitCurrent = /\b(?:this|current) (?:item|product|phone|laptop)\b/.test(text);
      const titleMatch =
        position == null && !explicitCurrent
          ? namedProduct(input, [
              ...new Map(
                [...chatMatches, ...context, ...(lastDiscussed ? [lastDiscussed] : [])].map(
                  (item) => [item.id, item],
                ),
              ).values(),
            ])
          : undefined;
      let id = position == null ? titleMatch?.id : context[position]?.id;
      if (position == null && id == null && !explicitCurrent) {
        const partial =
          kind === "add" || kind === "buy" ? partialProductMatches(input, chatMatches) : [];
        if (partial.length === 1) id = partial[0].id;
        else if (partial.length > 1) {
          finish({
            reply: `I found multiple matches: ${partial.map((item) => item.name).join(", ")}. Tell me which one to use.`,
          });
          return;
        } else {
          const products = await loadCatalog().catch(() => []);
          id = namedProduct(input, products)?.id;
          if (id == null && (kind === "add" || kind === "buy")) {
            const matches = partialProductMatches(input, products);
            if (matches.length === 1) id = matches[0].id;
            else if (matches.length > 1) {
              finish({
                reply: `Which product did you mean? Try the full name, such as ${matches
                  .slice(0, 3)
                  .map((item) => item.name)
                  .join(", ")}.`,
              });
              return;
            }
          }
        }
      }
      if (position == null) {
        const bareAction = !text.replace(
          /\b(?:add|to|cart|and|buy|checkout|please|can|you|now|for|me|this|it|that|the|current|product|item|i|want)\b|[^\p{L}\p{N}]+/gu,
          "",
        );
        if (kind === "info" || bareAction || explicitCurrent) {
          id ??= Number.isSafeInteger(pageProductId)
            ? pageProductId
            : context.length === 1
              ? context[0].id
              : /\b(?:this|it|that)\b/.test(text)
                ? lastDiscussed?.id
                : undefined;
        }
      }
      if (!id) {
        finish({
          reply: onSearch
            ? "Choose a product by name or position, for example “the first product”."
            : "Open a product or tell me which result or product name to use.",
        });
        return;
      }
      const product = await getProductById(id, controller.signal);
      if (controller.signal.aborted) return;
      if (kind === "open") {
        finish({ destination: { to: `/products/${id}`, label: product.name } });
        navigate(`/products/${id}`);
        onClose();
      } else if (kind === "info") {
        if (/\breviews?\b/.test(text)) {
          const reviews = await getProductDetailData<ProductReviewFeed>(
            id,
            "reviews",
            controller.signal,
          );
          finish({ product, reviews });
        } else {
          const known = knownProductResearch(product);
          const hasSpecs = Object.keys(product.specifications ?? {}).length > 2;
          const lookUpOnWeb =
            (!known && !hasSpecs) || /\b(?:online|internet|web|external|sources?)\b/.test(text);
          finish({ product, research: known, lookingUp: signedIn });
          const research =
            known ?? (hasSpecs ? undefined : await researchProduct(product, controller.signal));
          finish({ research });
          if (signedIn && !controller.signal.aborted) {
            const evidence = JSON.stringify({
              listing: {
                name: product.name,
                category: product.category,
                priceINR: product.price,
                stock: product.availableQuantity,
                description: product.description?.slice(0, 900),
                color: product.color,
                specifications: product.specifications,
              },
              references: research && {
                label: research.label,
                generalGuidance: research.guide,
                summary: research.summary,
                specs: research.specs,
                note: research.note,
              },
            });
            const answer = await answerProductQuestion(
              input.trim(),
              evidence,
              lookUpOnWeb,
              controller.signal,
            ).catch(() => null);
            finish({ aiAnswer: answer ?? undefined, lookingUp: false, aiUnavailable: !answer });
          }
        }
      } else if (kind === "save" || kind === "unsave") {
        const saving = kind === "save";
        if (wishlist.ids.has(id) === saving)
          finish({
            reply: saving
              ? `${product.name} is already in your wishlist.`
              : `${product.name} is already off your wishlist.`,
          });
        else if (await wishlist.toggle(id))
          finish({
            reply: saving
              ? `Saved ${product.name} to your wishlist.`
              : `Removed ${product.name} from your wishlist.`,
          });
        else finish({ reply: "Couldn’t update the wishlist. Please try again." });
      } else {
        if (product.availableQuantity < 1) {
          finish({ reply: `${product.name} is out of stock.` });
          return;
        }
        if (kind === "add" || addBeforeBuy || !cart.some((item) => item.product.id === id)) {
          if (!(await addToCart(product))) {
            finish({
              reply: `Couldn’t add ${product.name}. Check its stock or the quantity already in your cart.`,
            });
            return;
          }
        }
        if (kind === "buy") {
          const to = `/checkout?buy=${id}`;
          finish({
            destination: {
              to,
              label: "Checkout",
              note: `Review your order for ${product.name} at checkout.`,
            },
          });
          if (!controller.signal.aborted) {
            navigate(to);
            onClose();
          }
        } else {
          finish({
            destination: {
              to: "/cart",
              label: "Cart",
              note: `${product.name} added to your cart.`,
            },
          });
        }
      }
    } catch (error) {
      finish({
        reply: error instanceof Error ? error.message : "Unable to complete that request.",
      });
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function confirmCancellation() {
    if (pendingCancellation == null || busy) return;
    const orderId = pendingCancellation;
    setBusy(true);
    try {
      await updateAccountData(`/api/orders/${orderId}/cancel`, "POST", { reason: cancelReason });
      setPendingCancellation(undefined);
      setTurns((previous) => [
        ...previous,
        { message: "Confirm cancellation", reply: `Order #${orderId} was cancelled.` },
      ]);
      window.dispatchEvent(new Event("shopverse:account-updated"));
    } catch (error) {
      setTurns((previous) => [
        ...previous,
        {
          message: "Confirm cancellation",
          reply: error instanceof Error ? error.message : "Cancellation could not be completed.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function send(input: string, selectedPair?: number[]) {
    if (!input.trim() || busy) return;
    if (
      /\b(?:password|otp|verification code|cvv|card number)\s*(?:is\s+|to\s+|[:=]\s*)\S/i.test(
        input,
      )
    ) {
      setMessage("");
      setTurns((previous) => [
        ...previous,
        {
          message: "Account or payment information",
          reply:
            "Enter passwords, verification codes, and card details only in their designated ShopVerse forms.",
        },
      ]);
      return;
    }
    const text = normalizeAssistantCommand(input);
    setMessage("");
    const append = (result: Partial<Turn>) =>
      setTurns((previous) => [...previous, { message: input.trim(), ...result }]);
    if (
      /^(?:hi|hey|hello|good (?:morning|afternoon|evening))(?:[ ,]+(?:gemini|shopverse|(?:ai )?assistant|there))?[!.?]*$/.test(
        text,
      )
    ) {
      append({
        reply:
          "Hi! I’m the ShopVerse AI Assistant. I can help you find products, compare two options, or open your cart and orders.",
        suggestions: ["Phones", "Compare products", "Open my cart"],
      });
      return;
    }
    const comparePrompt =
      /^(?:(?:please|can you)\s+)?(?:(?:give|show|find|suggest)\s+(?:me\s+)?(?:some\s+|two\s+|2\s+)?(?:products?|items?|options?)\s+to\s+compare|compare(?:\s+(?:two\s+|2\s+)?(?:products?|items?|options?))?)[.!?]*$/.test(
        text,
      );
    if (comparePrompt) {
      const recent = turns.findLast((entry) => (entry.results?.length ?? 0) >= 2);
      append(
        recent
          ? { reply: "Select Compare on any two result cards above, then choose Compare selected." }
          : {
              reply:
                "What kind of products would you like to compare? Pick a category below or type two product names, such as “Compare Realme C35 and Oppo A57.”",
              suggestions: [
                ...(Number.isSafeInteger(pageProductId)
                  ? ["Compare this product with a similar product"]
                  : []),
                "Phones",
                "Laptops",
                "Sunglasses",
              ],
            },
      );
      return;
    }
    const comparison = text.match(/^(?:(?:please|can you)\s+)?compare\b\s*(.*)$/);
    if (comparison) {
      const latest = turns
        .findLast((entry) => entry.results?.length)
        ?.results?.map(({ product }) => product);
      const displayed =
        searchResults.current?.search === location.search && onSearch
          ? searchResults.current.products
          : [];
      const options = latest ?? displayed;
      let targets = comparison[1]
        .replace(/[.!?]+$/, "")
        .split(/\s+(?:and|with|to|vs\.?|versus)\s+/);
      if (/^(?:the )?(?:top|first) (?:2|two)(?: products| results)?$/.test(comparison[1]))
        targets = ["1", "2"];
      if (!selectedPair && targets.length !== 2) {
        append({
          reply:
            "Select Compare on any two chat result cards, or type the two result numbers or product names you want to compare.",
        });
        return;
      }
      const controller = new AbortController();
      activeRequest.current?.abort();
      activeRequest.current = controller;
      setBusy(true);
      try {
        const ids =
          selectedPair ??
          (await Promise.all(
            targets.map(async (target) => {
              if (
                /^(?:this|current)(?: (?:product|item|phone|laptop))?$/.test(target) &&
                Number.isSafeInteger(pageProductId)
              )
                return pageProductId;
              if (
                /^(?:an? |the )?(?:another|other|similar|comparable)(?: (?:product|item|phone|laptop))?$/.test(
                  target,
                ) &&
                Number.isSafeInteger(pageProductId)
              ) {
                const anchor = await getProductById(pageProductId, controller.signal);
                const related = await getProductDetailData<Product[]>(
                  pageProductId,
                  "related",
                  controller.signal,
                );
                return related.find(
                  (candidate) =>
                    candidate.availableQuantity > 0 && comparablePrice(candidate, anchor),
                )?.id;
              }
              const index = /^#?\d{1,2}$/.test(target)
                ? Number(target.replace("#", "")) - 1
                : requestedPosition(target);
              if (index != null) return options[index]?.id;
              const matches = partialProductMatches(target, options);
              if (matches.length === 1) return matches[0].id;
              const products = await loadCatalog();
              const catalogMatches = partialProductMatches(target, products);
              return (
                namedProduct(target, products)?.id ??
                (catalogMatches.length === 1 ? catalogMatches[0].id : undefined)
              );
            }),
          ));
        if (ids[0] == null || ids[1] == null || ids[0] === ids[1]) {
          append({ reply: "Choose two different products by their result numbers or full names." });
        } else {
          const products = await Promise.all(
            ids.map((id) => getProductById(id!, controller.signal)),
          );
          if (!controller.signal.aborted) {
            const turn = {
              message: input.trim(),
              comparison: products.map((product) => ({
                product,
                research: knownProductResearch(product),
              })),
            };
            setTurns((previous) => [...previous, turn]);
            const comparison = await Promise.all(
              products.map(async (product) => ({
                product,
                research: await researchProduct(product, controller.signal),
              })),
            );
            if (!controller.signal.aborted)
              setTurns((previous) =>
                previous.map((entry) => (entry === turn ? { ...entry, comparison } : entry)),
              );
          }
        }
      } catch {
        if (!controller.signal.aborted)
          append({ reply: "Couldn’t load the comparison. Please try again." });
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
      return;
    }
    if (
      /\b(?:don['’]?t|do not|never)\b.*\b(?:add|buy|cancel|turn|enable|disable|set|save|remove|delete|change)\b/.test(
        text,
      )
    ) {
      append({ reply: "I left everything as it was." });
      return;
    }
    if (/^(?:go back|previous page)[.!?]?$/.test(text)) {
      if (window.history.state?.idx > 0) navigate(-1);
      else navigate("/");
      onClose();
      return;
    }
    if (/^(?:confirm cancellation|confirm cancel order)[.!?]?$/.test(text)) {
      if (pendingCancellation != null) await confirmCancellation();
      else append({ reply: "Ask me to cancel an order first so you can confirm the exact order." });
      return;
    }
    if (/^(?:summarize|list|show items in) (?:my |the )?cart[.!?]?$/.test(text)) {
      const subtotal = cart.reduce((total, item) => total + item.product.price * item.quantity, 0);
      append({
        reply: cart.length
          ? `${cart.map(({ product, quantity }, index) => `${index + 1}. ${product.name} × ${quantity}`).join("\n")}\nItems subtotal: ${formatOrderPrice(subtotal)}.`
          : "Your cart is empty.",
      });
      return;
    }
    if (/^(?:summarize|list) (?:my |the )?wishlist[.!?]?$/.test(text)) {
      append({
        reply: wishlist.products.length
          ? wishlist.products.map((product, index) => `${index + 1}. ${product.name}`).join("\n")
          : wishlist.ids.size
            ? "Open the wishlist after signing in to see the saved product names."
            : "Your wishlist is empty.",
      });
      return;
    }
    const quantity = text.match(/\bquantity\s+(?:to\s+)?([0-9]+)\b/);
    const removeCart = /^remove\b.*\bcart\b/.test(text);
    if (removeCart || (quantity && /^(?:set|change|update)\b/.test(text))) {
      const position = requestedPosition(text);
      const item =
        position == null
          ? (cart.find(
              ({ product }) =>
                product.id ===
                namedProduct(
                  input,
                  cart.map((entry) => entry.product),
                )?.id,
            ) ?? (cart.length === 1 && !removeCart ? cart[0] : undefined))
          : cart[position];
      if (!item) {
        append({ reply: "Identify an item first, for example “Remove cart item 1.”" });
        return;
      }
      if (
        item.quantity !==
        availableForCheckout.find(({ product }) => product.id === item.product.id)?.quantity
      ) {
        append({
          reply:
            "This item has units reserved for a pending order. Resolve the order before changing it.",
        });
        return;
      }
      const target = removeCart ? 0 : Number(quantity?.[1]);
      if (!Number.isSafeInteger(target) || target < 0 || target > 5) {
        append({
          reply:
            "Choose a quantity from zero to five, subject to stock and the product’s order limit.",
        });
        return;
      }
      setBusy(true);
      try {
        const updated =
          target === item.quantity ||
          (target === 0
            ? await removeFromCart(item.product.id)
            : await updateQuantity(item.product.id, target - item.quantity));
        append({
          reply: updated
            ? target
              ? `Set ${item.product.name} to quantity ${target}.`
              : `Removed ${item.product.name} from your cart.`
            : "Couldn’t set that quantity. Check the cart for current stock and limits.",
        });
      } finally {
        setBusy(false);
      }
      return;
    }
    if (location.pathname === "/qr-payment" && /^check payment status[.!?]?$/.test(text)) {
      setBusy(true);
      try {
        const token = location.hash.slice(1);
        if (!/^[0-9a-f]{64}$/.test(token)) throw new Error("This payment link is unavailable.");
        const response = await fetch("/api/qr-payment", {
          credentials: "omit",
          cache: "no-store",
          headers: { "X-Checkout-Token": token },
        });
        if (!response.ok) throw new Error("Couldn’t check this payment link.");
        const payment: { status: string; totalAmount: number } = await response.json();
        append({
          reply: `Demo payment: ${payment.status.toLowerCase().replaceAll("_", " ")} · ${formatOrderPrice(payment.totalAmount)}.`,
        });
      } catch (error) {
        append({ reply: error instanceof Error ? error.message : "Couldn’t check the payment." });
      } finally {
        setBusy(false);
      }
      return;
    }
    const accountCommand = readAccountCommand(text, location.pathname);
    if (accountCommand) {
      if (!signedIn) {
        append({ reply: "Sign in before checking or changing account and order information." });
        return;
      }
      const controller = new AbortController();
      activeRequest.current?.abort();
      activeRequest.current = controller;
      setBusy(true);
      try {
        const result = await runAccountCommand(accountCommand, controller.signal);
        if (controller.signal.aborted) return;
        if (result.cancelOrderId != null) {
          setPendingCancellation(result.cancelOrderId);
          setCancelReason("CHANGED_MY_MIND");
        }
        if (result.changed) window.dispatchEvent(new Event("shopverse:account-updated"));
        append(result);
      } catch (error) {
        if (!controller.signal.aborted)
          append({
            reply: error instanceof Error ? error.message : "Couldn’t complete that request.",
          });
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
      return;
    }
    if (/^(?:save|add|remove)\b.*\bwishlist\b/.test(text) && !/\bcart\b/.test(text)) {
      await pageAction(input, text, text.startsWith("remove") ? "unsave" : "save", false);
      return;
    }
    const sort = requestedSort(text);
    if (sort !== undefined) {
      if (!onSearch || !sort)
        append({
          reply: onSearch
            ? "Try “sort by price low to high,” “sort by highest rated,” or “sort A to Z.”"
            : "Open search results or the catalog first, then ask me to sort those products.",
        });
      else {
        const params = new URLSearchParams(location.search);
        if (sort.value === "featured") params.delete("sort");
        else params.set("sort", sort.value);
        append({ reply: `Sorted the current results by ${sort.label}.` });
        navigate(`/?${params}`, { replace: true });
        onClose();
      }
      return;
    }
    const add =
      shorthandAddPosition(text) != null ||
      /\badd\b.*\bcart\b/.test(text) ||
      (/^(?:please )?add\b/.test(text) && requestedPosition(text) != null);
    const buy =
      /\bbuy\b/.test(text) &&
      (add ||
        Number.isSafeInteger(pageProductId) ||
        requestedPosition(text) != null ||
        /\bbuy (?:this|that|it|now)\b/.test(text) ||
        /^(?:please |i want to )?buy\s+\S/.test(text));
    const explicitInfo =
      /\b(?:about|details?|specs|specifications|everything|information|how much)\b/.test(text);
    const shoppingSearch = /\b(?:find|under|below|budget|looking|recommend)\b/.test(text);
    const productQuestion =
      Number.isSafeInteger(pageProductId) &&
      /^(?:(?:please|can you)\s+)?(?:what|which|how|does|do|is|are|has|can|tell me|explain)\b/.test(
        text,
      );
    const info =
      explicitInfo ||
      (!shoppingSearch &&
        (productQuestion ||
          /\b(?:battery|storage|memory|ram|processor|display|quality|reviews?|price|stock|features)\b/.test(
            text,
          )));
    if (add || buy) {
      if (/\b(?:don['’]?t|do not|never|without|how (?:do|can|to))\b/.test(text)) {
        append({
          reply: "To add an item, say “Add this product to cart” or use its Add to cart button.",
        });
      } else {
        await pageAction(input, text, buy ? "buy" : "add", add);
      }
      return;
    }
    const selected = /^(?:open|show|view)\s/.test(text) && requestedPosition(text) != null;
    const destination = assistantDestination(input) ?? assistantDestination(text);
    if (destination) {
      setTurns((previous) => [...previous, { message: input.trim(), destination }]);
      if (!destination.note) {
        navigate(destination.to);
        onClose();
      }
      return;
    }
    if (info || selected) {
      await pageAction(input, text, info ? "info" : "open", false);
      return;
    }
    const help = /^(?:help|what can you do)[.!?]?$/i.test(input.trim());
    if (help) {
      append({
        reply:
          "I can sort your search results, show product details and sources, add an item to your cart, or take you to checkout.",
      });
      return;
    }
    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;
    const turn: Turn = { message: input.trim() };
    setTurns((previous) => [...previous, turn]);
    setBusy(true);
    try {
      const products = await loadCatalog().catch(() => []);
      if (controller.signal.aborted) return;
      const prior = turns.findLast((entry) => entry.request)?.request;
      const categories = [...new Set(products.map((product) => product.category))];
      let request = readShoppingRequest(turn.message, categories, prior);
      const params = new URLSearchParams();
      if (request.category) params.set("category", request.category);
      if (request.query) params.set("query", request.query);
      if (request.budget) params.set("budget", String(request.budget));
      if (signedIn && personalize) params.set("personalize", "true");
      let results = await findProductMatches(params, controller.signal);
      if (results.length === 0 && signedIn && !controller.signal.aborted) {
        const onProductPage = Number.isSafeInteger(pageProductId);
        const interpretation = await interpretShoppingRequest(
          turn.message,
          onProductPage,
          controller.signal,
        ).catch(() => null);
        if (interpretation?.intent === "COMPARE_CURRENT" && onProductPage) {
          const comparison = await (async () => {
            const [product, related] = await Promise.all([
              getProductById(pageProductId, controller.signal),
              getProductDetailData<Product[]>(pageProductId, "related", controller.signal),
            ]);
            const alternative = related.find(
              (candidate) => candidate.availableQuantity > 0 && comparablePrice(candidate, product),
            );
            if (!alternative) return null;
            return [product, alternative].map((item) => ({
              product: item,
              research: knownProductResearch(item),
            }));
          })().catch(() => null);
          if (comparison && !controller.signal.aborted) {
            const preview = { ...turn, comparison };
            setTurns((previous) => previous.map((entry) => (entry === turn ? preview : entry)));
            const researched = await Promise.all(
              comparison.map(async ({ product }) => ({
                product,
                research: await researchProduct(product, controller.signal),
              })),
            );
            if (!controller.signal.aborted)
              setTurns((previous) =>
                previous.map((entry) =>
                  entry === preview ? { ...entry, comparison: researched } : entry,
                ),
              );
            return;
          }
        }
        if (
          interpretation?.intent === "SEARCH" &&
          !/\b(?:must|required|essential|only|without|above|over|at least|no)\b/i.test(turn.message)
        ) {
          const corrected = readShoppingRequest(interpretation.query, categories);
          const category = request.category || corrected.category;
          if (category || corrected.query) {
            if (category) params.set("category", category);
            if (corrected.query) params.set("query", corrected.query);
            else params.delete("query");
            const retry = await findProductMatches(params, controller.signal).catch(() => []);
            if (retry.length > 0) {
              results = retry;
              request = { ...request, category, query: corrected.query };
            }
          }
        }
      }
      if (controller.signal.aborted) return;
      setTurns((previous) =>
        previous.map((entry) => (entry === turn ? { ...entry, request, results } : entry)),
      );
      onMatches(
        results.map(({ product }) => product),
        request,
      );
    } catch {
      if (!controller.signal.aborted)
        setTurns((previous) =>
          previous.map((entry) => (entry === turn ? { ...entry, failed: true } : entry)),
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function addMatch(product: Product) {
    if (cartProduct != null) return;
    setCartProduct(product.id);
    setCartNotice("");
    try {
      const added = await addToCart(product);
      setCartNotice(
        added
          ? `${product.name} added to your cart.`
          : "Could not add this item. Check its stock and your cart quantity.",
      );
    } catch {
      setCartNotice("Could not add this item. Please try again.");
    } finally {
      setCartProduct(undefined);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(message);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="assistant-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-auto bottom-0 left-0 m-0 h-[min(94dvh,49rem)] max-h-none w-full max-w-none overflow-hidden rounded-t-[1.75rem] border border-[#cfdfd3] bg-[#f5f8f5] text-[#172725] shadow-[0_26px_84px_#091a1660] backdrop:bg-[#101c19]/55 sm:inset-auto sm:bottom-5 sm:left-auto sm:right-5 sm:w-[min(35rem,94vw)] sm:rounded-[1.75rem]"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center justify-between gap-1.5 bg-[#173f34] px-3 py-3.5 text-white sm:gap-3 sm:px-5">
          <div className="flex items-center gap-2 sm:gap-3">
            <ShopVerseLogo className="size-10 rounded-xl ring-1 ring-white/35" />
            <h2 id="assistant-title" className="text-base font-semibold tracking-tight sm:text-lg">
              AI Assistant
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {turns.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setTurns([]);
                  setMessage("");
                  setPendingCancellation(undefined);
                  setComparisonSelection([]);
                }}
                className="min-h-11 whitespace-nowrap rounded-lg px-1.5 text-xs font-medium hover:bg-white/10 disabled:opacity-50 sm:px-2"
              >
                New chat
              </button>
            )}
            <button
              type="button"
              aria-label="Close AI Assistant"
              onClick={onClose}
              className="grid size-11 place-items-center rounded-lg hover:bg-white/10"
            >
              <Icon name="close" />
            </button>
          </div>
        </header>
        <div
          ref={thread}
          role="log"
          aria-label="Shopping conversation"
          className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5"
        >
          <div className="rounded-2xl border border-[#dbe6dc] bg-[#f5f8f4] p-4 sm:p-5">
            <h3 className="text-lg font-semibold tracking-tight">
              {page.commands.length ? page.title : "What are you shopping for?"}
            </h3>
            <p className="mt-1 bg-[#f5f8f4] text-sm text-[#50625a]">
              {page.commands.length
                ? "Choose a suggestion or type your own command for this page."
                : "Describe what you need, or ask me to open your cart, orders, or account settings."}
            </p>
          </div>
          {page.commands.length > 0 && (
            <section aria-label="Suggestions for this page">
              <h3 className="mb-2 text-xs font-semibold text-[#486358]">Commands for this page</h3>
              <div className="flex flex-wrap gap-2">
                {page.commands.map((option) => (
                  <button
                    key={option}
                    type="button"
                    disabled={busy}
                    onClick={() => void send(option)}
                    className="min-h-10 rounded-full border border-[#d8e5db] bg-white px-3 text-left text-sm font-medium text-[#245147] hover:bg-[#edf5ed] disabled:opacity-50"
                  >
                    {option}
                  </button>
                ))}
              </div>
            </section>
          )}
          {turns.length === 0 && page.commands.length === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { title: "Find products", icon: "search" as const, options: productSuggestions },
                { title: "Open a page", icon: "next" as const, options: pageSuggestions },
              ].map(({ title, icon, options }) => (
                <section key={title} aria-label={title}>
                  <h3 className="mb-2 px-1 text-xs font-semibold text-[#486358]">{title}</h3>
                  <div className="grid gap-1.5">
                    {options.slice(0, 3).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => void send(option)}
                        className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[#d8e5db] bg-white px-3 py-2 text-left text-sm font-medium text-[#245147] hover:border-[#8ab29f] hover:bg-[#edf5ed]"
                      >
                        {option}
                        <Icon name={icon} className="size-4 shrink-0" />
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
          {turns.map(
            (
              {
                message: text,
                request,
                results,
                failed,
                destination,
                reply,
                product,
                research,
                reviews,
                invoice,
                comparison,
                suggestions,
                aiAnswer,
                lookingUp,
                aiUnavailable,
              },
              index,
            ) => (
              <div key={index} className="space-y-3">
                <p className="ml-auto w-fit max-w-[86%] break-words rounded-2xl rounded-tr-sm bg-[#dcebe0] px-3 py-2 text-sm font-medium">
                  {text}
                </p>
                {destination ? (
                  <div className="rounded-xl border border-[#dbe6dc] bg-white p-3 text-sm">
                    {destination.note && <p className="mb-2 text-[#50625a]">{destination.note}</p>}
                    <Link
                      to={destination.to}
                      onClick={onClose}
                      className="inline-flex min-h-10 items-center gap-2 font-semibold text-[#255649] hover:underline"
                    >
                      Open {destination.label} <Icon name="next" className="size-4" />
                    </Link>
                  </div>
                ) : comparison ? (
                  <section
                    aria-label="Product comparison"
                    className="rounded-2xl border border-[#dbe6dc] bg-white p-3 text-sm"
                  >
                    <h3 className="mb-3 font-bold text-[#193d33]">Product comparison</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {comparison.map(({ product, research }) => (
                        <div
                          key={product.id}
                          className="min-w-0 space-y-2 rounded-xl bg-[#f2f7f2] p-2.5"
                        >
                          {product.image && (
                            <img
                              src={product.image}
                              alt=""
                              className="h-20 w-full object-contain"
                            />
                          )}
                          <Link
                            to={`/products/${product.id}`}
                            onClick={onClose}
                            className="block break-words font-semibold text-[#255649] hover:underline"
                          >
                            {product.name}
                          </Link>
                          <p className="font-semibold">{formatOrderPrice(product.price)}</p>
                          <p>
                            {product.availableQuantity ? "In stock" : "Out of stock"}
                            {product.rating == null ? "" : ` · ★ ${product.rating}/5`}
                          </p>
                          {product.color && <p>Color: {product.color}</p>}
                          {product.description && (
                            <p className="break-words text-xs text-[#50625a]">
                              {product.description}
                            </p>
                          )}
                          {Object.entries({
                            ...Object.fromEntries(
                              (research?.specs ?? []).map(({ label, value }) => [label, value]),
                            ),
                            ...product.specifications,
                          }).map(([label, value]) => (
                            <p key={label} className="break-words text-xs">
                              <strong>{label}: </strong>
                              {value}
                            </p>
                          ))}
                          {research?.specs && (
                            <a
                              href={research.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-[#255649] underline"
                            >
                              {research.label}
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={cartProduct != null || !product.availableQuantity}
                            onClick={() => void addMatch(product)}
                            aria-label={`Add to cart: ${product.name}`}
                            className="min-h-10 text-xs font-semibold text-[#255649] underline disabled:opacity-50"
                          >
                            Add to cart
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : product ? (
                  <div className="space-y-3 rounded-2xl border border-[#dbe6dc] bg-white p-4 text-sm">
                    <Link
                      to={`/products/${product.id}`}
                      onClick={onClose}
                      className="font-semibold text-[#255649] hover:underline"
                    >
                      {product.name}
                    </Link>
                    <p className="font-semibold">
                      {formatOrderPrice(product.price)} ·{" "}
                      {product.availableQuantity > 0
                        ? `${product.availableQuantity} in stock`
                        : "Out of stock"}
                    </p>
                    <p className="text-[#50625a]">
                      {product.category}
                      {product.color ? ` · ${product.color}` : ""}
                      {product.rating == null ? "" : ` · Catalog rating ${product.rating}/5`}
                    </p>
                    {product.description && (
                      <p className="whitespace-pre-wrap break-words text-[#50625a]">
                        {product.description}
                      </p>
                    )}
                    {!!Object.keys(product.specifications ?? {}).length && (
                      <dl className="grid grid-cols-2 gap-2 rounded-xl bg-[#f5f8f4] p-3 text-xs">
                        {Object.entries(product.specifications ?? {}).map(([label, value]) => (
                          <div key={label} className="min-w-0">
                            <dt className="font-semibold text-[#193d33]">{label}</dt>
                            <dd className="break-words text-[#50625a]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {lookingUp && (
                      <p role="status" className="text-xs text-[#50625a]">
                        Checking for more product information…
                      </p>
                    )}
                    {aiUnavailable && (
                      <p className="text-xs text-[#50625a]">
                        AI answer is currently unavailable. See the product information below.
                      </p>
                    )}
                    {aiAnswer && (
                      <section aria-label="AI answer" className="rounded-xl bg-[#eef5eb] p-3">
                        <h3 className="mb-1 font-semibold text-[#245147]">
                          {aiAnswer.sources.length ? "AI answer with web sources" : "AI answer"}
                        </h3>
                        <p className="whitespace-pre-line break-words">{aiAnswer.text}</p>
                        {aiAnswer.sources.length > 0 && (
                          <ul className="mt-2 space-y-1">
                            {aiAnswer.sources.map(({ title, url }) => (
                              <li key={url}>
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#255649] underline"
                                >
                                  {title}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                        {aiAnswer.searchSuggestions && (
                          <iframe
                            title="Google Search suggestions"
                            sandbox="allow-popups allow-popups-to-escape-sandbox"
                            referrerPolicy="no-referrer"
                            className="mt-2 h-24 w-full border-0"
                            srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https://www.gstatic.com; form-action 'none'; base-uri 'none'"><base target="_blank">${aiAnswer.searchSuggestions}`}
                          />
                        )}
                      </section>
                    )}
                    {reviews ? (
                      <div className="space-y-2 border-t border-[#e2ebe2] pt-3">
                        <h3 className="font-semibold text-[#193d33]">ShopVerse customer reviews</h3>
                        <p className="text-[#50625a]">
                          {reviews.total
                            ? `${reviews.average?.toFixed(1)} out of 5 from ${reviews.total} reviews`
                            : "No reviews yet."}
                        </p>
                        {reviews.reviews.slice(0, 3).map((review) => (
                          <p key={review.id} className="break-words text-[#50625a]">
                            <strong>
                              {review.name} · {review.rating}/5
                            </strong>{" "}
                            {review.comment}
                          </p>
                        ))}
                      </div>
                    ) : research ? (
                      <div className="space-y-2 border-t border-[#e2ebe2] pt-3">
                        <h3 className="font-semibold text-[#193d33]">
                          {research.guide
                            ? "What to check before buying"
                            : research.specs
                              ? "Manufacturer specifications"
                              : "Online product background"}
                        </h3>
                        {research.summary && <p className="text-[#50625a]">{research.summary}</p>}
                        {research.specs && (
                          <dl className="divide-y divide-[#eaf0ea]">
                            {research.specs.map(({ label, value }) => (
                              <div
                                key={label}
                                className="grid grid-cols-[minmax(5rem,1fr)_2fr] gap-2 py-1.5"
                              >
                                <dt className="font-medium">{label}</dt>
                                <dd className="text-[#50625a]">{value}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                        {research.note && (
                          <p className="text-xs leading-relaxed text-[#50625a]">{research.note}</p>
                        )}
                        <a
                          href={research.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block font-semibold text-[#255649] underline"
                        >
                          {research.label}
                        </a>
                      </div>
                    ) : (
                      !aiAnswer?.sources.length && (
                        <div className="space-y-2 border-t border-[#e2ebe2] pt-3">
                          <p className="text-xs text-[#50625a]">
                            For details beyond this listing, check the seller or manufacturer’s
                            specifications.
                          </p>
                          <a
                            href={productSourceSearch(product)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block font-semibold text-[#255649] underline"
                          >
                            Search the web for this product
                          </a>
                        </div>
                      )
                    )}
                  </div>
                ) : reply ? (
                  <div className="space-y-2 rounded-xl border border-[#dbe6dc] bg-white p-3 text-sm">
                    <p className="whitespace-pre-line break-words">{reply}</p>
                    {suggestions && (
                      <div className="flex flex-wrap gap-2" aria-label="Suggested commands">
                        {suggestions.map((option) => (
                          <button
                            key={option}
                            type="button"
                            disabled={busy}
                            onClick={() => void send(option)}
                            className="min-h-10 rounded-full border border-[#d8e5db] px-3 font-medium text-[#245147] hover:bg-[#edf5ed] disabled:opacity-50"
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                    {invoice && <ChatInvoice invoice={invoice} />}
                  </div>
                ) : failed ? (
                  <p role="alert" className="text-sm text-rose-800">
                    I couldn’t load matches. Try sending your request again.
                  </p>
                ) : results ? (
                  <div className="space-y-2.5">
                    <p className="text-sm font-semibold text-[#1b3d35]">
                      {results.length
                        ? `${results.length} in-stock ${results.length === 1 ? "match" : "matches"}${request?.budget ? ` within ${formatOrderPrice(request.budget)}` : ""}`
                        : "I couldn’t find an in-stock match. Try raising your budget or changing a feature."}
                    </p>
                    <ul className="space-y-2">
                      {results.map(({ product, matchedTerms, catalogFeatures }, rank) => (
                        <li
                          key={product.id}
                          className="rounded-2xl border border-[#dbe6dc] bg-white px-2.5 pt-2.5"
                        >
                          <Link
                            to={`/products/${product.id}`}
                            onClick={onClose}
                            className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 hover:text-[#255649]"
                          >
                            <span className="relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-[#f0f3ee]">
                              {product.image && (
                                <img
                                  src={product.image}
                                  alt=""
                                  onLoad={(event) => {
                                    event.currentTarget.dataset.loaded = "true";
                                  }}
                                  className="peer absolute inset-0 size-full object-contain opacity-0 data-[loaded=true]:opacity-100"
                                />
                              )}
                              <Icon
                                name="bag"
                                className="size-5 text-[#527064] peer-data-[loaded=true]:invisible"
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="block break-words text-sm font-semibold">
                                {rank + 1}. {product.name}
                              </span>
                              {rank === 0 && (
                                <span className="text-[0.65rem] font-semibold text-[#477358]">
                                  Best match
                                </span>
                              )}
                              <span className="mt-0.5 block text-sm font-bold text-[#255649]">
                                {formatOrderPrice(product.price)}
                              </span>
                              {(catalogFeatures.length > 0 || matchedTerms.length > 0) && (
                                <span className="mt-1 block text-xs leading-relaxed text-[#50625a]">
                                  {catalogFeatures.length
                                    ? catalogFeatures.join(" · ")
                                    : `Matches ${matchedTerms.slice(0, 4).join(", ")}`}
                                </span>
                              )}
                            </span>
                            <Icon name="next" className="size-4 text-[#356254]" />
                          </Link>
                          <button
                            type="button"
                            disabled={cartProduct != null}
                            onClick={() => void addMatch(product)}
                            aria-label={`${cartProduct === product.id ? "Adding…" : "Add to cart"}: ${product.name}`}
                            className="ml-[4.75rem] inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#255649] hover:underline disabled:opacity-50"
                          >
                            <Icon name="cart" className="size-4" />{" "}
                            {cartProduct === product.id ? "Adding…" : "Add to cart"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Select ${product.name} to compare`}
                            aria-pressed={comparisonSelection.some(
                              (item) => item.id === product.id,
                            )}
                            disabled={
                              busy ||
                              (comparisonSelection.length === 2 &&
                                !comparisonSelection.some((item) => item.id === product.id))
                            }
                            onClick={() =>
                              setComparisonSelection((previous) =>
                                previous.some((item) => item.id === product.id)
                                  ? previous.filter((item) => item.id !== product.id)
                                  : previous.length < 2
                                    ? [...previous, product]
                                    : previous,
                              )
                            }
                            className="ml-2 min-h-11 rounded-lg px-2 text-xs font-semibold text-[#255649] hover:bg-[#edf5ed] disabled:opacity-45 aria-pressed:bg-[#e2efe3]"
                          >
                            {comparisonSelection.some((item) => item.id === product.id)
                              ? "Selected"
                              : "Compare"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-[#50625a]">Checking the catalog…</p>
                )}
              </div>
            ),
          )}
        </div>
        <form onSubmit={submit} className="shrink-0 border-t border-[#dfe7df] bg-white p-3 sm:p-4">
          {comparisonSelection.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[#eef5eb] px-3 py-1.5 text-xs">
              <span role="status" className="min-w-0 flex-1 break-words text-[#36594c]">
                {comparisonSelection.length} of 2 selected ·{" "}
                {comparisonSelection.map((item) => item.name).join(" and ")}
              </span>
              <button
                type="button"
                onClick={() => setComparisonSelection([])}
                disabled={busy}
                className="min-h-9 px-2 font-semibold text-[#255649] hover:underline"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy || comparisonSelection.length !== 2}
                onClick={() => {
                  void send(
                    `Compare ${comparisonSelection.map((item) => item.name).join(" and ")}`,
                    comparisonSelection.map((item) => item.id),
                  );
                }}
                className="min-h-9 rounded-lg bg-[#17463a] px-3 font-semibold text-white disabled:opacity-50"
              >
                Compare selected
              </button>
            </div>
          )}
          {pendingCancellation != null && (
            <div className="mb-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <label className="block font-medium">
                Reason for cancelling order #{pendingCancellation}
                <select
                  value={cancelReason}
                  onChange={(event) =>
                    setCancelReason(event.target.value as AssistantCancellationReason)
                  }
                  className="mt-1 block min-h-9 w-full rounded-lg border border-amber-300 bg-white px-2"
                >
                  {Object.entries(cancellationReasons).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmCancellation()}
                  className="min-h-10 rounded-lg bg-red-800 px-3 font-semibold text-white disabled:opacity-50"
                >
                  Confirm cancellation
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingCancellation(undefined)}
                  className="min-h-10 rounded-lg px-3 font-semibold hover:bg-amber-100"
                >
                  Keep order
                </button>
              </div>
            </div>
          )}
          {cartNotice && (
            <p role="status" className="mb-2 text-xs text-[#465b53]">
              {cartNotice}
            </p>
          )}
          {signedIn && (
            <label className="mb-2 flex w-fit items-center gap-2 text-xs text-[#465b53]">
              <input
                type="checkbox"
                checked={personalize}
                onChange={(event) => setPersonalize(event.target.checked)}
              />
              Use my recent shopping activity
            </label>
          )}
          {draft.length >= 2 && !busy && (productOptions.length > 0 || pageOptions.length > 0) && (
            <div aria-label="Suggested messages" className="mb-2 flex flex-wrap gap-1.5">
              {[...productOptions, ...pageOptions].slice(0, 4).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => void send(option)}
                  className="min-h-8 rounded-full border border-[#dce8dd] bg-[#f1f7f0] px-2.5 text-xs font-medium text-[#285548] hover:bg-[#e2efe3]"
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-2xl border border-[#cbdacf] bg-[#f7faf7] px-2 py-1.5 focus-within:ring-2 focus-within:ring-[#45836d]">
            <input
              autoFocus
              aria-label="Ask AI Assistant"
              value={message}
              maxLength={160}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="A phone under ₹25,000…"
              className="h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-slate-600"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!message.trim() || busy}
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1b5143] text-white hover:bg-[#143e34] disabled:opacity-40"
            >
              <Icon name="arrowUp" />
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
