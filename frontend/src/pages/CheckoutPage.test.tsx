import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import type { SavedAddress } from "../services/orderService";
import CheckoutPage from "./CheckoutPage";

const mocks = vi.hoisted(() => ({ getOrderData: vi.fn(), refreshCart: vi.fn() }));
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 7, fullName: "Shopper" } }),
}));
vi.mock("../context/CartContext", () => ({ useCart: vi.fn() }));
vi.mock("../services/orderService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/orderService")>()),
  getOrderData: mocks.getOrderData,
}));

import { useCart } from "../context/CartContext";

const defaultAddress: SavedAddress = {
  id: 2,
  defaultAddress: true,
  name: "Home recipient",
  address: "42 Main Road",
  city: "Mumbai",
  pincode: "400001",
  phone: "9876543210",
  state: "Maharashtra",
};

function openCheckout(price: number, failFirstLoad = false) {
  const failedPaths = new Set<string>();
  mocks.getOrderData.mockImplementation(async (path: string) => {
    if (failFirstLoad && !failedPaths.has(path)) {
      failedPaths.add(path);
      throw new TypeError("Failed to fetch");
    }
    if (path === "/saved-addresses")
      return [
        {
          ...defaultAddress,
          id: 1,
          defaultAddress: false,
          name: "Work recipient",
          phone: "9123456780",
        },
        defaultAddress,
      ];
    if (path === "/payment-options") return { simulationEnabled: true, razorpayTestEnabled: false };
    throw new Error(`Unexpected checkout request: ${path}`);
  });
  mocks.refreshCart.mockResolvedValue(true);
  vi.mocked(useCart).mockReturnValue({
    availableForCheckout: [
      {
        product: {
          id: 10,
          name: "Headphones",
          category: "Audio",
          price,
          availableQuantity: 5,
          rating: null,
          originalPrice: null,
          image: null,
        },
        quantity: 1,
        unitIds: ["unit-10"],
      },
    ],
    cart: [],
    cartLoading: false,
    cartUnavailable: false,
    refreshCart: mocks.refreshCart,
    addToCart: vi.fn(),
    updateQuantity: vi.fn(),
    removeFromCart: vi.fn(),
    flushCart: vi.fn(),
  });
  render(
    <MemoryRouter initialEntries={["/checkout"]}>
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders/42" element={<h1>Order 42</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("uses the default delivery address and phone to place a ₹30,000 COD order", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ token: "test-token" }))
    .mockResolvedValueOnce(Response.json({ id: 42 }, { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  openCheckout(30_000);

  const address = await screen.findByRole<HTMLInputElement>("radio", { name: /home recipient/i });
  expect(address.checked).toBe(true);
  expect(screen.getByText("Phone: 9876543210")).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>("radio", { name: /cash on delivery/i }).checked).toBe(
    true,
  );
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

  expect(await screen.findByRole("heading", { name: "Order 42" })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const [url, request] = fetchMock.mock.calls[1];
  expect(url).toMatch(/\/api\/orders$/);
  expect(request).toMatchObject({ method: "POST", headers: { "X-XSRF-TOKEN": "test-token" } });
  expect(JSON.parse(String(request?.body))).toMatchObject({
    fullName: defaultAddress.name,
    address: defaultAddress.address,
    phone: defaultAddress.phone,
    paymentMethod: "CASH_ON_DELIVERY",
    items: [{ productId: 10, quantity: 1, cartUnitIds: ["unit-10"] }],
  });
  expect(mocks.refreshCart).toHaveBeenCalledOnce();
});

it("disables COD above ₹30,000 and requires a valid demo UPI number", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  openCheckout(30_000.01);

  expect(screen.getByRole<HTMLInputElement>("radio", { name: /cash on delivery/i }).disabled).toBe(
    true,
  );
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Select a payment method" }).disabled,
  ).toBe(true);
  fireEvent.click(await screen.findByRole("radio", { name: "UPI (demo)" }));
  const field = screen.getByLabelText<HTMLInputElement>("UPI number");
  expect(field.checkValidity()).toBe(false);
  fireEvent.change(field, { target: { value: "12345" } });
  expect(field.validity.patternMismatch).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Pay and place order" }));
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: "9876543210" } });
  expect(field.checkValidity()).toBe(true);
});

it("formats card expiry and immediately flags an invalid month", async () => {
  openCheckout(1_000);
  fireEvent.click(await screen.findByRole("radio", { name: "Credit or debit card (demo)" }));
  const field = screen.getByLabelText<HTMLInputElement>("Expiry date");
  fireEvent.change(field, { target: { value: "1399" } });
  expect(field.value).toBe("13/99");
  expect(screen.getByText("Incorrect month. Enter 01–12.")).toBeTruthy();
  expect(field.checkValidity()).toBe(false);
  fireEvent.change(field, { target: { value: "1299" } });
  expect(field.value).toBe("12/99");
  expect(screen.queryByText("Incorrect month. Enter 01–12.")).toBeNull();
  expect(field.checkValidity()).toBe(true);
});

it("retries saved addresses and payment options after load failures", async () => {
  openCheckout(30_001, true);

  fireEvent.click(await screen.findByRole("button", { name: "Retry saved addresses" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry payment options" }));
  expect(
    (await screen.findByRole<HTMLInputElement>("radio", { name: /home recipient/i })).checked,
  ).toBe(true);
  expect(await screen.findByRole("radio", { name: "UPI (demo)" })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("reuses the same order request ID when retrying after a lost response", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ token: "first-token" }))
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValueOnce(Response.json({ token: "retry-token" }))
    .mockResolvedValueOnce(Response.json({ id: 42 }, { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  openCheckout(1_000);

  await screen.findByRole("radio", { name: /home recipient/i });
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "We couldn’t confirm your order",
  );
  fireEvent.click(screen.getByRole("button", { name: "Retry order" }));

  expect(await screen.findByRole("heading", { name: "Order 42" })).toBeTruthy();
  const firstBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
  const retryBody = JSON.parse(String(fetchMock.mock.calls[3][1]?.body));
  expect(firstBody.requestId).toEqual(expect.any(String));
  expect(retryBody).toEqual(firstBody);
});
