import { captureException, init, type ErrorEvent } from "@sentry/react";

export function sanitizeErrorEvent(event: ErrorEvent): ErrorEvent {
  delete event.request;
  delete event.user;
  delete event.breadcrumbs;
  delete event.extra;
  delete event.contexts;
  delete event.transaction;
  delete event.message;
  delete event.logentry;
  for (const exception of event.exception?.values ?? []) {
    delete exception.value;
    for (const frame of exception.stacktrace?.frames ?? []) {
      frame.filename = frame.filename?.split(/[?#]/, 1)[0];
      frame.abs_path = frame.abs_path?.split(/[?#]/, 1)[0];
      delete frame.vars;
    }
  }
  return event;
}

export function initializeErrorTracking() {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!import.meta.env.PROD || !dsn) return;
  init({
    dsn,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || "production",
    release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
    initialScope: { tags: { component: "frontend" } },
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    integrations: (integrations) => integrations.filter(({ name }) => name !== "BrowserSession"),
    maxBreadcrumbs: 0,
    beforeSend: sanitizeErrorEvent,
  });
}

export function reportRequestFailure(operation: "cart-sync" | "cart-update" | "checkout", status?: number) {
  if (!import.meta.env.PROD || !import.meta.env.VITE_SENTRY_DSN?.trim() || (status != null && status < 500)) return;
  captureException(new Error("ShopVerse request failed"), {
    tags: { operation, failure: status == null ? "network" : String(status) },
    fingerprint: [operation, status == null ? "network" : "server"],
  });
}
