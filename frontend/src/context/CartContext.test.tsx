import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "../services/productService";
import { CartProvider, useCart } from "./CartContext";

const mocks = vi.hoisted(() => ({
  accountId: undefined as number | undefined,
  updateCart: vi.fn(),
  getCart: vi.fn(),
}));

vi.mock("./AuthContext", () => ({
  useAuth: () => ({
    user: mocks.accountId == null ? null : { id: mocks.accountId },
    isLoading: false,
  }),
}));
vi.mock("../services/orderService", () => ({ updateAccountData: mocks.updateCart, getAccountData: mocks.getCart }));

const product: Product = {
  id: 10, name: "Headphones", category: "Audio", price: 1_500,
  originalPrice: null, rating: null, image: null, availableQuantity: 10,
};

beforeEach(() => {
  mocks.accountId = undefined;
  mocks.updateCart.mockReset();
  mocks.getCart.mockReset();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CartProvider", () => {
  it("explains a failed saved cart load and recovers through Reload cart", async () => {
    mocks.accountId = 7;
    const savedItem = { product, quantity: 1, unitIds: ["existing-unit"] };
    mocks.getCart.mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ accountId: 7, pending: [], items: [savedItem] });
    const { result } = renderHook(useCart, { wrapper: CartProvider });

    expect((await screen.findByRole("alert")).textContent).toContain("Could not sync your saved cart");
    await waitFor(() => expect(result.current.cartUnavailable).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Reload cart" }));
    await waitFor(() => expect(result.current.cart).toEqual([savedItem]));
    expect(result.current.cartUnavailable).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps guest items available after a storage failure and saves them on retry", async () => {
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage temporarily unavailable", "QuotaExceededError");
    });
    const cart = renderHook(useCart, { wrapper: CartProvider });
    await act(async () => { expect(await cart.result.current.addToCart(product)).toBe(true); });
    expect(cart.result.current.cart).toMatchObject([{ product: { id: 10 }, quantity: 1 }]);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not save your guest cart");

    write.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Retry saving cart" }));
    expect(screen.queryByRole("alert")).toBeNull();
    cart.unmount();
    expect(renderHook(useCart, { wrapper: CartProvider }).result.current.cart)
      .toMatchObject([{ product: { id: 10 }, quantity: 1 }]);
  });

  it("persists guest items through a remount and allows removal", async () => {
    const first = renderHook(useCart, { wrapper: CartProvider });
    await act(async () => { expect(await first.result.current.addToCart(product)).toBe(true); });
    first.unmount();

    const next = renderHook(useCart, { wrapper: CartProvider });
    expect(next.result.current.cart).toMatchObject([{ product: { id: 10 }, quantity: 1 }]);
    await act(async () => { expect(await next.result.current.removeFromCart(product.id)).toBe(true); });
    expect(next.result.current.cart).toEqual([]);
  });

  it.each([
    { price: 50_000, availableQuantity: 10, limit: 5 },
    { price: 50_000.01, availableQuantity: 10, limit: 1 },
    { price: 1_000, availableQuantity: 2, limit: 2 },
  ])("applies the quantity limit of $limit at ₹$price with $availableQuantity in stock", async ({ price, availableQuantity, limit }) => {
    const cart = renderHook(useCart, { wrapper: CartProvider }).result;
    const listing = { ...product, price, availableQuantity };
    await act(async () => {
      for (let count = 0; count < limit; count++) {
        expect(await cart.current.addToCart(listing)).toBe(true);
      }
      expect(await cart.current.addToCart(listing)).toBe(false);
    });
    expect(cart.current.cart[0].quantity).toBe(limit);
  });

  it("sends guest units on sign-in, preserves account units, and clears uploaded guest units", async () => {
    const { result, rerender } = renderHook(useCart, { wrapper: CartProvider });
    await act(async () => {
      for (let count = 0; count < 3; count++) await result.current.addToCart(product);
    });
    const guestIds = result.current.cart[0].unitIds;
    const mergedIds = ["account-first", "account-second", ...guestIds];
    mocks.updateCart.mockResolvedValue({
      accountId: 7, pending: [], items: [{ product, quantity: 5, unitIds: mergedIds }],
    });
    mocks.accountId = 7;
    rerender();

    await waitFor(() => expect(result.current.cart).toEqual([{ product, quantity: 5, unitIds: mergedIds }]));
    expect(mocks.updateCart).toHaveBeenCalledExactlyOnceWith("/api/account/cart", "POST", {
      accountId: 7,
      adds: guestIds.map((id) => ({ id, productId: product.id })),
      removes: [],
    });

    mocks.accountId = undefined;
    rerender();
    expect(result.current.cart).toEqual([]);
  });
});
