import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("an unregistered email opens the registration page with the email prefilled", async ({
  page,
}) => {
  const email = `missing-${randomUUID()}@gmail.com`;
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("unused-browser-test-password");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/register");
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveValue(email);
  await expect(page.getByRole("status")).toContainText("Please create your account");
});

test("theme selection persists across pages and reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("the homepage recovers after a failed catalog request", async ({ page }) => {
  const catalogUrl = "http://localhost:8080/api/products";
  await page.route(catalogUrl, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Products could not be loaded");
  await page.unroute(catalogUrl);
  await page.getByRole("button", { name: "Retry loading products" }).click();
  await expect(page.getByRole("button", { name: "Ask AI Assistant" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("unknown routes recover and the assistant starts a new chat on navigation", async ({
  page,
}) => {
  await page.goto("/missing-shopverse-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to ShopVerse" }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Ask AI Assistant" }).click();

  const assistant = page.getByRole("dialog", { name: "AI Assistant" });
  await expect(assistant).toBeVisible();
  await assistant.getByRole("textbox", { name: "Ask AI Assistant" }).fill("Hi");
  await assistant.getByRole("button", { name: "Send message" }).click();
  const greeting = assistant.getByText("Hi! I’m the ShopVerse AI Assistant.", { exact: false });
  await expect(greeting).toBeVisible();
  await assistant.getByRole("button", { name: "Close AI Assistant" }).click();
  await page.getByRole("button", { name: "Ask AI Assistant" }).click();
  await expect(greeting).toBeVisible();

  await assistant.getByRole("textbox", { name: "Ask AI Assistant" }).fill("Open my cart");
  await assistant.getByRole("button", { name: "Send message" }).click();
  await expect(page).toHaveURL("/cart");
  await expect(page.getByRole("heading", { name: "Your Shopping Cart" })).toBeVisible();
  await page.getByRole("button", { name: "Open AI Assistant" }).click();
  await expect(assistant).toBeVisible();
  await expect(greeting).toHaveCount(0);
});
