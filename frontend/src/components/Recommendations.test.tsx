import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getRecommendations, type Product, type RecommendationInterest, type RecommendationResult } from "../services/productService";
import { updateAccountData } from "../services/orderService";
import Recommendations from "./Recommendations";

const session = vi.hoisted(() => ({ user: null as { id: number } | null }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: session.user }) }));
vi.mock("../context/CartContext", () => ({ useCart: () => ({ cart: [] }) }));
vi.mock("../context/WishlistContext", () => ({ useWishlist: () => ({ ids: new Set() }) }));
vi.mock("../services/productService", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/productService")>(),
  getRecommendations: vi.fn(),
}));
vi.mock("../services/orderService", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/orderService")>(),
  updateAccountData: vi.fn(),
}));

const product = (id: number, name: string, category: string, price: number, availableQuantity = 5): Product => ({
  id, name, category, price, availableQuantity, image: null, originalPrice: null, rating: 4,
});
const laptop = product(1, "Travel Laptop", "Laptops", 40_000);
const laptopAlternative = product(2, "Light Laptop", "Laptops", 44_000);
const glasses = product(3, "Polarized Glasses", "Sunglasses", 2_000);
const glassesAlternative = product(4, "Classic Glasses", "Sunglasses", 1_900);
const fragrance = product(5, "Citrus Fragrance", "Fragrances", 2_700);

function interest(category: string, budget: number): RecommendationInterest {
  return { category, budget, minimumPrice: null, query: null, score: 1, noMatchesInPriceRange: false };
}

function feed(overrides: Partial<RecommendationResult>): RecommendationResult {
  return { personalized: true, products: [], purchasedProductIds: [], dismissedProductIds: [], interests: [], groups: [], ...overrides };
}

function openHome(catalog: Product[], recent: Product[] = []) {
  const onChooseCategory = vi.fn();
  render(<MemoryRouter>
    <Recommendations signedIn={Boolean(session.user)} catalog={catalog} recent={recent}
      fallback={catalog} onAssistant={vi.fn()} onChooseCategory={onChooseCategory} />
  </MemoryRouter>);
  return onChooseCategory;
}

beforeEach(() => {
  session.user = null;
  localStorage.clear();
  vi.resetAllMocks();
  class Observer {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps a lead for each interest and puts eligible alternatives in their category rows", async () => {
  session.user = { id: 7 };
  const soldOut = product(6, "Sold Out Laptop", "Laptops", 42_000, 0);
  const dismissed = product(7, "Dismissed Glasses", "Sunglasses", 2_100);
  const purchased = product(8, "Purchased Laptop", "Laptops", 43_000);
  vi.mocked(getRecommendations).mockResolvedValue(feed({
    interests: [interest("Laptops", 45_000), interest("Sunglasses", 2_500)],
    dismissedProductIds: [dismissed.id],
    purchasedProductIds: [purchased.id],
    groups: [
      { category: "Laptops", items: [
        { product: soldOut }, { product: purchased }, { product: laptop },
        { product: laptopAlternative, reason: "Matches your laptop budget." },
      ] },
      { category: "Sunglasses", items: [
        { product: dismissed }, { product: glasses }, { product: glassesAlternative },
      ] },
    ],
  }));
  openHome([laptop, laptopAlternative, glasses, glassesAlternative], [glasses]);

  const laptops = within(await screen.findByRole("region", { name: "More in Laptops" }));
  const sunglasses = within(screen.getByRole("region", { name: "More in Sunglasses" }));
  const top = within(screen.getByRole("region", { name: "Best products for you" }));
  expect(top.getAllByRole("article")).toHaveLength(2);
  for (const lead of [laptop, glasses]) {
    expect(top.getByRole("link", { name: lead.name }).getAttribute("href")).toBe(`/products/${lead.id}`);
  }
  expect(laptops.getAllByRole("article")).toHaveLength(1);
  expect(laptops.getByRole("link", { name: laptopAlternative.name })).toBeTruthy();
  expect(laptops.getByText("Matches your laptop budget.")).toBeTruthy();
  expect(sunglasses.getAllByRole("article")).toHaveLength(1);
  expect(sunglasses.getByRole("link", { name: glassesAlternative.name })).toBeTruthy();
});

it("keeps an unmatched budget, shows general picks separately, and refreshes after a budget edit", async () => {
  session.user = { id: 7 };
  vi.mocked(getRecommendations)
    .mockResolvedValueOnce(feed({
      interests: [{ ...interest("Laptops", 1), noMatchesInPriceRange: true }],
    }))
    .mockResolvedValueOnce(feed({
      interests: [interest("Laptops", 45_000)],
      groups: [{ category: "Laptops", items: [{ product: laptop }] }],
    }));
  openHome([laptop, fragrance], [laptop]);

  const notice = within(await screen.findByRole("region", { name: "No laptops in your price range" }));
  expect(notice.getByText(/Saved budget Up to ₹1\.00/)).toBeTruthy();
  const general = within(screen.getByRole("region", { name: "General catalog picks" }));
  expect(general.getByRole("link", { name: fragrance.name })).toBeTruthy();
  expect(general.queryByRole("link", { name: laptop.name })).toBeNull();
  expect(screen.queryByRole("region", { name: "Best products for you" })).toBeNull();

  fireEvent.click(notice.getByRole("button", { name: "Edit budget" }));
  const budget = notice.getByRole<HTMLInputElement>("spinbutton", { name: /maximum price/i });
  expect(budget.value).toBe("1");
  fireEvent.change(budget, { target: { value: "45000" } });
  fireEvent.click(notice.getByRole("button", { name: "Save budget" }));

  const refreshed = within(await screen.findByRole("region", { name: "Best products for you" }));
  expect(refreshed.getByRole("link", { name: laptop.name })).toBeTruthy();
  expect(updateAccountData).toHaveBeenCalledExactlyOnceWith("/api/recommendations/interests/budget", "PUT", {
    accountId: 7, category: "Laptops", minimumPrice: null, budget: 45_000,
  });
  expect(screen.queryByRole("region", { name: "No laptops in your price range" })).toBeNull();
});

it("shows in-stock guest picks across categories and lets a first-time shopper choose a category", async () => {
  const soldOut = product(6, "Sold Out Sofa", "Furniture", 20_000, 0);
  vi.mocked(getRecommendations).mockResolvedValue(feed({
    personalized: false, products: [laptop, glasses, fragrance, soldOut],
  }));
  const chooseCategory = openHome([laptop, glasses, fragrance, soldOut]);

  const top = within(screen.getByRole("region", { name: "Best products for you" }));
  await top.findByRole("link", { name: laptop.name });
  expect(top.getAllByRole("article")).toHaveLength(3);
  expect(top.getByRole("link", { name: glasses.name })).toBeTruthy();
  expect(top.getByRole("link", { name: fragrance.name })).toBeTruthy();
  const starter = within(screen.getByRole("region", { name: "Start with a category" }));
  expect(starter.queryByRole("link", { name: "Furniture" })).toBeNull();
  const category = starter.getByRole("link", { name: "Sunglasses" });
  expect(category.getAttribute("href")).toBe("/?browse=1&category=Sunglasses");
  fireEvent.click(category);
  expect(chooseCategory).toHaveBeenCalledExactlyOnceWith("Sunglasses");
});
