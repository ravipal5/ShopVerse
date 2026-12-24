import { randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const api = "http://localhost:8080/api";
const productName = "American Football";

test("a shopper places a cash-on-delivery order from the cart", async ({ page }) => {
  const account = {
    fullName: "Browser Test Shopper",
    mobile: String(randomInt(9000000000, 10000000000)),
    email: `shopverse-e2e-${randomUUID()}@gmail.com`,
    password: "BrowserTest7!Shop",
  };
  const csrf = await page.request.get(`${api}/auth/csrf`);
  await expect(csrf).toBeOK();
  const { token } = await csrf.json();
  const headers = { "X-XSRF-TOKEN": token };
  const signup = await page.request.post(`${api}/auth/register/request`, { headers, data: account });
  await expect(signup).toBeOK();
  const { challengeId, demoCode } = await signup.json();
  expect(demoCode).toMatch(/^[0-9]{6}$/);
  const confirmed = await page.request.post(`${api}/auth/register`, {
    headers, data: { challengeId, code: demoCode },
  });
  await expect(confirmed).toBeOK();

  // The catalog seeder finishes asynchronously with respect to the health endpoint.
  let productId: number | undefined;
  await expect.poll(async () => {
    const response = await page.request.get(`${api}/products`);
    if (response.ok()) {
      const products: { id: number; name: string }[] = await response.json();
      productId = products.find(({ name }) => name === productName)?.id;
    }
    return productId;
  }, { timeout: 20_000 }).toBeDefined();

  // Keep the optional third-party postal lookup independent of the order flow.
  await page.route("https://api.postalpincode.in/pincode/400001", (route) => route.abort());
  await page.goto(`/products/${productId}`);
  await expect(page.getByRole("heading", { name: productName, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await page.getByRole("link", { name: "Go to cart", exact: true }).click();

  await expect(page.getByRole("link", { name: productName, exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Proceed to Checkout" }).click();
  await page.getByLabel("Full Name").fill(account.fullName);
  await page.getByLabel("Street Address").fill("42 Main Road");
  await page.getByLabel("PIN Code").fill("400001");
  await page.getByLabel("City").fill("Mumbai");
  await page.getByLabel("State", { exact: true }).fill("Maharashtra");
  await page.getByLabel("Phone", { exact: true }).fill("9876543210");
  await expect(page.getByRole("radio", { name: "Cash on delivery" })).toBeChecked();
  await page.getByRole("button", { name: "Place Order" }).click();

  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByRole("heading", { name: /^Order #\d+$/ })).toBeVisible();
  await expect(page.getByText("Status: placed", { exact: true })).toBeVisible();
  await expect(page.getByText("Cash on delivery", { exact: true })).toBeVisible();
  await expect(page.getByText(/42 Main Road, Mumbai/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Items", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: productName, exact: true })).toBeVisible();

  await page.goto("/cart");
  await expect(page.getByText("Your cart is empty", { exact: true })).toBeVisible();
});
