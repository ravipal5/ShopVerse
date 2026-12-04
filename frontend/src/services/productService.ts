
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";

export interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
  originalPrice: number | null;
  rating: number | null;
  image: string | null;
  description?: string | null;
  color?: string | null;
  galleryImages?: string[];
  specifications?: Record<string, string>;
  availableQuantity: number;
}

export const isSingleUnitProduct = (product: Product) => product.price > 50_000;

export const maxProductQuantity = (product: Product) =>
  Math.min(isSingleUnitProduct(product) ? 1 : 5, Math.max(0, product.availableQuantity));

export function productStockLabel(quantity: number) {
  if (quantity === 0) return "Out of stock";
  if (quantity < 5) return `Only ${quantity} left`;
  return "";
}

export interface RecommendationResult {
  personalized: boolean;
  products: Product[];
  purchasedProductIds: number[];
  dismissedProductIds: number[];
  interests: RecommendationInterest[];
  groups: { category: string; items: ExplainedRecommendation[] }[];
}

export type ExplainedRecommendation = { product: Product; reason?: string };
export type RecommendationInterest = {
  category: string; query: string | null; budget: number | null; minimumPrice: number | null; score: number;
  noMatchesInPriceRange: boolean;
};

export type ProductMatch = { product: Product; matchedTerms: string[]; catalogFeatures: string[] };

async function requestAssistant<T>(action: "interpret" | "product-answer", body: object, signal: AbortSignal): Promise<T | null> {
  const csrf = await fetch(`${API_BASE_URL}/api/auth/csrf`, { credentials: "include", signal });
  if (!csrf.ok) return null;
  const { token } = await csrf.json();
  const response = await fetch(`${API_BASE_URL}/api/assistant/${action}`, {
    method: "POST", credentials: "include", signal,
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token },
    body: JSON.stringify(body),
  });
  if (response.status !== 200) return null;
  return response.json();
}

export function interpretShoppingRequest(message: string, onProductPage: boolean, signal: AbortSignal) {
  return requestAssistant<{ intent: "SEARCH" | "COMPARE_CURRENT"; query: string }>("interpret", { message, onProductPage }, signal);
}

export type ProductAnswer = { text: string; sources: { title: string; url: string }[]; searchSuggestions: string };

export function answerProductQuestion(question: string, evidence: string, lookUpOnWeb: boolean, signal: AbortSignal) {
  return requestAssistant<ProductAnswer>("product-answer", { question, evidence, lookUpOnWeb },
    AbortSignal.any([signal, AbortSignal.timeout(16_000)]));
}

export async function findProductMatches(params: URLSearchParams, signal: AbortSignal): Promise<ProductMatch[]> {
  const response = await fetch(`${API_BASE_URL}/api/product-finder?${params}`, {
    cache: "no-store", credentials: "include", signal,
  });
  if (!response.ok) throw new Error("Could not find products. Please try again.");
  return response.json();
}

const pendingInteractions = new Set<Promise<void>>();
const dismissalWrites = new Map<string, Promise<void>>();

export function recordProductInteraction(productId: number, type: "PRODUCT_VIEW" | "CART_ADD") {
  return recordShoppingActivity("/api/product-interactions", { productId, type });
}

export function recordShoppingSearch(accountId: number, request: import("./shoppingRequest").ShoppingRequest) {
  return recordShoppingActivity("/api/shopping-searches", { accountId, ...request });
}

export function saveRecommendationDismissal(accountId: number, productId: number, dismissed: boolean) {
  const key = `${accountId}:${productId}`;
  const write = recordShoppingActivity(`/api/recommendations/dismissals/${productId}`,
    { accountId, dismissed }, "PUT", dismissalWrites.get(key));
  dismissalWrites.set(key, write);
  void write.then(() => { if (dismissalWrites.get(key) === write) dismissalWrites.delete(key); });
}

function recordShoppingActivity(path: string, body: object, method = "POST", previous?: Promise<void>) {
  const send = async () => {
    await previous;
    const signal = AbortSignal.timeout(2500);
    const csrf = await fetch(`${API_BASE_URL}/api/auth/csrf`, { credentials: "include", signal });
    if (!csrf.ok) return;
    const { token } = await csrf.json();
    await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token },
      body: JSON.stringify(body),
      signal,
    });
  };
  const pending = send().catch(() => {
    // Tracking failures should never interrupt shopping.
  });
  pendingInteractions.add(pending);
  void pending.then(() => pendingInteractions.delete(pending));
  return pending;
}

export async function getRecommendations(signal: AbortSignal): Promise<RecommendationResult> {
  await Promise.all(pendingInteractions);
  const response = await fetch(`${API_BASE_URL}/api/recommendations`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Failed to load recommendations");
  return response.json();
}

export async function getProducts(): Promise<Product[]> {
  const response = await fetch(`${API_BASE_URL}/api/products`, { cache: "no-store" });

  if (!response.ok) {
    throw new Error("Failed to fetch products");
  }

  return response.json() as Promise<Product[]>;
}

export async function getProductById(id: number, signal?: AbortSignal): Promise<Product> {
  const response = await fetch(`${API_BASE_URL}/api/products/${id}`, { cache: "no-store", signal });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error("Product not found");
    }

    throw new Error("Failed to fetch product details");
  }

  return response.json() as Promise<Product>;
}

export interface ProductReview {
  id: number;
  name: string;
  rating: number;
  comment: string;
  updatedAt: string;
}

export interface ProductReviewFeed {
  total: number;
  average: number | null;
  canReview: boolean;
  reviews: ProductReview[];
  ownReview: ProductReview | null;
}

export async function getProductDetailData<T>(id: number, section: "related" | "reviews" | "availability",
    signal: AbortSignal): Promise<T> {
  const suffix = section === "related" ? "?includeUnavailable=true" : "";
  const response = await fetch(`${API_BASE_URL}/api/products/${id}/${section}${suffix}`, {
    credentials: "include", cache: "no-store", signal,
  });
  if (!response.ok) throw new Error(`Unable to load product ${section}.`);
  return response.json();
}

export async function saveProductReview(id: number, rating: number, comment: string) {
  const csrf = await fetch(`${API_BASE_URL}/api/auth/csrf`, { credentials: "include" });
  if (!csrf.ok) throw new Error("Unable to initialize your review. Please try again.");
  const { token } = await csrf.json();
  const response = await fetch(`${API_BASE_URL}/api/products/${id}/reviews`, {
    method: "PUT", credentials: "include",
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token },
    body: JSON.stringify({ rating, comment }),
  });
  if (response.status === 403) throw new Error("Sign in with the account that ordered this product to review it.");
  if (!response.ok) throw new Error("Unable to save your review. Please try again.");
  return response.json() as Promise<ProductReview>;
}
