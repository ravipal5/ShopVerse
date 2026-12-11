import { afterEach, expect, it, vi } from "vitest";
import { captureException, init } from "@sentry/react";
import { initializeErrorTracking, reportRequestFailure, sanitizeErrorEvent } from "./errorTracking";

vi.mock("@sentry/react", () => ({ init: vi.fn(), captureException: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("only enables tracking for a production build with a DSN", () => {
  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_SENTRY_DSN", "");
  initializeErrorTracking();
  vi.stubEnv("PROD", false);
  vi.stubEnv("VITE_SENTRY_DSN", "https://public@example.test/1");
  initializeErrorTracking();
  reportRequestFailure("checkout");
  expect(init).not.toHaveBeenCalled();
  expect(captureException).not.toHaveBeenCalled();

  vi.stubEnv("PROD", true);
  initializeErrorTracking();
  expect(init).toHaveBeenCalledWith(expect.objectContaining({ beforeSend: sanitizeErrorEvent }));
});

it("reports operational failures without reporting expected validation errors", () => {
  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_SENTRY_DSN", "https://public@example.test/1");
  reportRequestFailure("checkout", 400);
  reportRequestFailure("checkout", 503);
  reportRequestFailure("cart-sync");

  expect(captureException).toHaveBeenCalledTimes(2);
  expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
    tags: { operation: "checkout", failure: "503" },
  }));
  expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
    tags: { operation: "cart-sync", failure: "network" },
  }));
});

it("removes customer data while preserving stack locations for debugging", () => {
  const event = sanitizeErrorEvent({
    type: undefined,
    request: { data: "address", headers: { Authorization: "secret" } },
    user: { email: "shopper@example.test" },
    breadcrumbs: [{ message: "checkout details" }],
    extra: { phone: "sample" },
    transaction: "/checkout?customer=sample",
    exception: { values: [{ type: "TypeError", value: "private data", stacktrace: {
      frames: [{ filename: "/assets/storefront.js?token=secret", lineno: 4, vars: { token: "secret" } }],
    } }] },
  });
  expect(event).toEqual({
    type: undefined,
    exception: { values: [{ type: "TypeError", stacktrace: { frames: [
      { filename: "/assets/storefront.js", lineno: 4, abs_path: undefined },
    ] } }] },
  });
});
