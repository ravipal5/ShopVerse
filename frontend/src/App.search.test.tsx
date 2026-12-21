import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { getProducts, type Product } from "./services/productService";

vi.mock("./context/AuthContext", () => ({ useAuth: () => ({ user: null, isLoading: false }) }));
vi.mock("./context/CartContext", () => ({ useCart: () => ({ cart: [] }) }));
vi.mock("./context/WishlistContext", () => ({ useWishlist: () => ({ ids: new Set() }) }));
vi.mock("./context/ShoppingAssistantContext", () => ({
  useShoppingAssistant: () => ({
    recentIds: [],
    rememberProducts: vi.fn(),
    publishSearchResults: vi.fn(),
  }),
}));
vi.mock("./services/productService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./services/productService")>()),
  getProducts: vi.fn(),
}));

function listing(
  id: number,
  name: string,
  category: string,
  price: number,
  specifications: Product["specifications"],
): Product {
  return {
    id,
    name,
    category,
    price,
    specifications,
    image: null,
    originalPrice: null,
    rating: 4,
    availableQuantity: 5,
  };
}

const dell = listing(1, "Dell Travel Laptop", "Laptops", 30_000, {
  Brand: "Dell",
  Processor: "Intel Core i5",
  Display: "14 inch",
});
const asus = listing(2, "Asus Studio Laptop", "Laptops", 50_000, {
  Brand: "Asus",
  Processor: "AMD Ryzen 7",
  Display: "15.6 inch",
});
const lenovo = listing(3, "Lenovo Budget Laptop", "Laptops", 29_999.99, {
  Brand: "Lenovo",
  Processor: "Intel Core i5",
});
const premiumDell = listing(4, "Dell Premium Laptop", "Laptops", 50_000.01, {
  Brand: "Dell",
  Processor: "Intel Core i7",
});
const glasses = listing(5, "Polarized Sunglasses", "Sunglasses", 1_900, {
  Brand: "SunCo",
  "Product type": "Polarized eyewear",
});

function SearchLocation() {
  return <output aria-label="Current search parameters">{useLocation().search}</output>;
}

function params() {
  return new URLSearchParams(screen.getByLabelText("Current search parameters").textContent ?? "");
}

function resultNames() {
  const results = within(screen.getByRole("region", { name: /Results for/ }));
  return results
    .getAllByRole("article")
    .map((card) => within(card).getByRole("heading").textContent);
}

async function openLaptopSearch() {
  render(
    <MemoryRouter initialEntries={["/?q=Laptops"]}>
      <App />
      <SearchLocation />
    </MemoryRouter>,
  );
  await screen.findByText("4 products");
  const sidebar = screen.getByRole("complementary", { name: "Categories and filters" });
  fireEvent.click(within(sidebar).getByRole("button", { name: "Categories and filters" }));
  return within(screen.getByRole("region", { name: "Catalog filters" }));
}

beforeEach(() => {
  vi.mocked(getProducts).mockResolvedValue([dell, asus, lenovo, premiumDell, glasses]);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows a recoverable error when the catalog cannot load", async () => {
  vi.mocked(getProducts)
    .mockRejectedValueOnce(new Error("Network unavailable"))
    .mockResolvedValueOnce([dell]);
  render(
    <MemoryRouter initialEntries={["/?q=Laptops"]}>
      <App />
    </MemoryRouter>,
  );
  expect((await screen.findByRole("alert")).textContent).toContain("Products could not be loaded");
  fireEvent.click(screen.getByRole("button", { name: "Retry loading products" }));
  await screen.findByText("1 product");
  expect(resultNames()).toEqual([dell.name]);
});

it("shows only result categories and switches to the new category's details", async () => {
  const filters = await openLaptopSearch();
  const categories = within(screen.getByRole("region", { name: "Categories in search results" }));
  expect(categories.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Laptops",
  ]);
  fireEvent.click(filters.getByText("Processor", { exact: true }));
  expect(filters.getByRole("checkbox", { name: "Intel Core i5" })).toBeTruthy();
  expect(filters.getByRole("checkbox", { name: "AMD Ryzen 7" })).toBeTruthy();
  fireEvent.click(filters.getByRole("checkbox", { name: "Intel Core i5" }));
  expect(params().get("processor")).toBe("Intel Core i5");

  fireEvent.change(screen.getByRole("searchbox", { name: "Search products" }), {
    target: { value: "Sunglasses" },
  });
  await screen.findByText("1 product");
  expect(resultNames()).toEqual([glasses.name]);
  expect(categories.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Sunglasses",
  ]);
  const sunglassesFilters = within(screen.getByRole("region", { name: "Catalog filters" }));
  expect(sunglassesFilters.queryByText("Processor", { exact: true })).toBeNull();
  expect(sunglassesFilters.queryByText("Screen size", { exact: true })).toBeNull();
  fireEvent.click(sunglassesFilters.getByText("Product type", { exact: true }));
  expect(sunglassesFilters.getByRole("checkbox", { name: "Polarized eyewear" })).toBeTruthy();
  expect(params().has("processor")).toBe(false);
});

it("combines selected brands as alternatives and restores all results when cleared", async () => {
  const filters = await openLaptopSearch();
  fireEvent.click(filters.getByText("Brand", { exact: true }));
  const brands = within(filters.getByRole("group", { name: "Brand" }));
  expect(brands.queryByRole("checkbox", { name: "SunCo" })).toBeNull();
  fireEvent.click(brands.getByRole("checkbox", { name: "Dell" }));
  expect(resultNames()).toEqual(expect.arrayContaining([dell.name, premiumDell.name]));
  expect(resultNames()).toHaveLength(2);

  fireEvent.click(brands.getByRole("checkbox", { name: "Asus" }));
  expect(brands.getByRole<HTMLInputElement>("checkbox", { name: "Dell" }).checked).toBe(true);
  expect(brands.getByRole<HTMLInputElement>("checkbox", { name: "Asus" }).checked).toBe(true);
  expect(params().getAll("brand")).toEqual(["Dell", "Asus"]);
  expect(resultNames()).toEqual(expect.arrayContaining([dell.name, asus.name, premiumDell.name]));
  expect(resultNames()).toHaveLength(3);

  fireEvent.click(filters.getByRole("button", { name: "Clear Brand selections" }));
  expect(params().has("brand")).toBe(false);
  expect(resultNames()).toHaveLength(4);
});

it("rejects an inverted range, includes both price boundaries, and clears the applied bounds", async () => {
  const filters = await openLaptopSearch();
  fireEvent.click(filters.getByText("Price", { exact: true }));
  const min = () => filters.getByRole("spinbutton", { name: "Min price (₹)" });
  const max = () => filters.getByRole("spinbutton", { name: "Max price (₹)" });
  const apply = () => fireEvent.click(filters.getByRole("button", { name: "Apply price" }));
  fireEvent.change(min(), { target: { value: "50000" } });
  fireEvent.change(max(), { target: { value: "30000" } });
  apply();
  expect(filters.getByRole("alert").textContent).toContain(
    "Minimum price must be lower than or equal to maximum price.",
  );
  expect(params().has("min")).toBe(false);
  expect(params().has("max")).toBe(false);
  expect(resultNames()).toHaveLength(4);

  fireEvent.change(min(), { target: { value: "30000" } });
  fireEvent.change(max(), { target: { value: "50000" } });
  apply();
  expect(filters.queryByRole("alert")).toBeNull();
  expect(params().get("min")).toBe("30000");
  expect(params().get("max")).toBe("50000");
  expect(resultNames().sort()).toEqual([asus.name, dell.name].sort());

  fireEvent.click(filters.getByRole("button", { name: "Clear price" }));
  expect(params().has("min")).toBe(false);
  expect(params().has("max")).toBe(false);
  expect(resultNames()).toHaveLength(4);
});
