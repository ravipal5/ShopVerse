import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../context/AuthContext";
import ForgotPassword from "./ForgotPassword";
import Login from "./Login";
import Register from "./Register";

const shopper = { id: 7, fullName: "Test Shopper", email: "shopper@gmail.com" };
const password = "ShopperPassword7!";
const mobile = "9876543210";
const demoCode = "739124";
const challenge = { challengeId: "test-challenge", demoCode };
const csrfToken = "test-csrf";

type Request = { path: string; body: Record<string, unknown> };
const requests: Request[] = [];
let signedIn: boolean;

function openAccountFlow(path: string, handlePost: (request: Request) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.slice(url.indexOf("/api/"));
      expect(init?.credentials).toBe("include");
      if (path === "/api/auth/me") return Response.json({ authenticated: signedIn, ...shopper });
      if (path === "/api/auth/csrf") return Response.json({ token: csrfToken });
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("X-XSRF-TOKEN")).toBe(csrfToken);
      const request = { path, body: JSON.parse(String(init?.body)) };
      requests.push(request);
      return handlePost(request);
    }),
  );
  render(
    <MemoryRouter initialEntries={[{ pathname: path, state: { from: { pathname: "/account" } } }]}>
      <AuthProvider>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/" element={<SignedInProfile />} />
          <Route path="/account" element={<SignedInProfile />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

function SignedInProfile() {
  const { user } = useAuth();
  return <h1>{user ? `Profile for ${user.email}` : "Guest"}</h1>;
}

function fill(
  label: string | RegExp,
  value: string,
  scope: Pick<typeof screen, "getByLabelText"> = screen,
) {
  fireEvent.change(scope.getByLabelText(label), { target: { value } });
}

function submit(name: string, scope: Pick<typeof screen, "getByRole"> = screen) {
  fireEvent.click(scope.getByRole("button", { name }));
}

const dialogPrototype = HTMLDialogElement.prototype;
const needsDialogMethods = typeof dialogPrototype.showModal !== "function";

beforeEach(() => {
  requests.length = 0;
  signedIn = false;
  if (needsDialogMethods) {
    Object.defineProperties(dialogPrototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false;
        },
      },
    });
  }
});

afterEach(() => {
  cleanup();
  if (needsDialogMethods) {
    Reflect.deleteProperty(dialogPrototype, "showModal");
    Reflect.deleteProperty(dialogPrototype, "close");
  }
  vi.unstubAllGlobals();
});

it("redirects an unknown email to registration and preserves the email", async () => {
  openAccountFlow("/login", () =>
    Response.json(
      {
        message: "No account found. Please create your account.",
        code: "ACCOUNT_NOT_FOUND",
      },
      { status: 404 },
    ),
  );
  fill("Email address", shopper.email);
  fill("Password", password);
  submit("Sign In");
  await screen.findByRole("heading", { name: "Create account" });
  expect(screen.getByLabelText("Email address")).toHaveProperty("value", shopper.email);
  expect(screen.getByRole("status").textContent).toContain("Please create your account");
});

it("redirects an unknown mobile to registration and preserves the mobile", async () => {
  openAccountFlow("/login", () =>
    Response.json({ detail: "No account found. Please create your account." }, { status: 404 }),
  );
  submit("Login with OTP");
  fireEvent.click(screen.getByRole("radio", { name: "Mobile number" }));
  fill("Registered mobile number", mobile);
  submit("Send sign-in code");
  await screen.findByRole("heading", { name: "Create account" });
  expect(screen.getByLabelText(/Mobile number/)).toHaveProperty("value", mobile);
});

it("validates signup and links the optional mobile number with a verification code", async () => {
  openAccountFlow("/register", ({ path }) => {
    if (path === "/api/auth/register") return Response.json(shopper, { status: 201 });
    if (path === "/api/auth/login") {
      signedIn = true;
      return Response.json(shopper);
    }
    if (path === "/api/account/security/mobile/request") return Response.json(challenge);
    if (path === "/api/account/security/mobile/confirm") return new Response(null, { status: 204 });
    throw new Error(`Unexpected request: ${path}`);
  });
  fill("Full name", shopper.fullName);
  fill("Email address", "shopper@example.com");
  fill("Password", password);
  fill("Confirm password", "WrongConfirmation9!");
  submit("Create account");
  expect(requests).toEqual([]);
  expect(screen.getByLabelText<HTMLInputElement>("Email address").validity.patternMismatch).toBe(
    true,
  );

  fill("Email address", shopper.email);
  submit("Create account");
  expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
  expect(requests).toEqual([]);
  fill("Confirm password", password);
  fill(/mobile number/i, `abc${mobile}111`);
  expect(screen.getByLabelText<HTMLInputElement>(/mobile number/i).value).toBe(mobile);
  submit("Create account");

  const dialog = within(await screen.findByRole("dialog", { name: "Verify your mobile number" }));
  fill("Verification code", demoCode, dialog);
  submit("Verify mobile", dialog);
  expect(await screen.findByRole("heading", { name: `Profile for ${shopper.email}` })).toBeTruthy();
  expect(requests).toEqual([
    {
      path: "/api/auth/register",
      body: { fullName: shopper.fullName, email: shopper.email, password },
    },
    { path: "/api/auth/login", body: { email: shopper.email, password } },
    { path: "/api/account/security/mobile/request", body: { mobile, password } },
    {
      path: "/api/account/security/mobile/confirm",
      body: { challengeId: challenge.challengeId, code: demoCode },
    },
  ]);
});

it("shows invalid email credentials and signs in to the requested profile after a retry", async () => {
  openAccountFlow("/login", ({ path, body }) => {
    expect(path).toBe("/api/auth/login");
    expect(body.email).toBe(shopper.email);
    if (body.password !== password) return Response.json({}, { status: 401 });
    signedIn = true;
    return Response.json(shopper);
  });
  fill("Email address", shopper.email);
  fill("Password", "WrongPassword9!");
  submit("Sign In");
  expect(await screen.findByText("Invalid email or password.")).toBeTruthy();
  fill("Password", password);
  submit("Sign In");
  expect(await screen.findByRole("heading", { name: `Profile for ${shopper.email}` })).toBeTruthy();
});

it("keeps the mobile OTP dialog open after a wrong code and opens the same profile after verification", async () => {
  openAccountFlow("/login", ({ path, body }) => {
    if (path === "/api/auth/mobile-login/request") {
      expect(body).toEqual({ mobile });
      return Response.json(challenge);
    }
    expect(path).toBe("/api/auth/mobile-login/confirm");
    expect(body.challengeId).toBe(challenge.challengeId);
    if (body.code !== demoCode)
      return Response.json({ detail: "Incorrect verification code." }, { status: 400 });
    signedIn = true;
    return Response.json(shopper);
  });
  submit("Login with OTP");
  fireEvent.click(screen.getByRole("radio", { name: "Mobile number" }));
  fill("Registered mobile number", mobile);
  submit("Send sign-in code");
  const dialog = within(await screen.findByRole("dialog", { name: "Sign in with your mobile" }));
  expect(dialog.getByText(demoCode)).toBeTruthy();
  fill("Verification code", "111111", dialog);
  submit("Verify and sign in", dialog);
  expect((await dialog.findByRole("alert")).textContent).toBe("Incorrect verification code.");
  fill("Verification code", demoCode, dialog);
  submit("Verify and sign in", dialog);
  expect(await screen.findByRole("heading", { name: `Profile for ${shopper.email}` })).toBeTruthy();
});

it("signs in with the mobile number and password", async () => {
  openAccountFlow("/login", ({ path, body }) => {
    expect(path).toBe("/api/auth/login");
    expect(body).toEqual({ mobile, password });
    signedIn = true;
    return Response.json(shopper);
  });
  fireEvent.click(screen.getByRole("radio", { name: "Mobile number" }));
  fill("Registered mobile number", mobile);
  fill("Password", password);
  submit("Sign In");
  expect(await screen.findByRole("heading", { name: `Profile for ${shopper.email}` })).toBeTruthy();
});

it("signs in with an email OTP", async () => {
  openAccountFlow("/login", ({ path, body }) => {
    if (path === "/api/auth/email-login/request") {
      expect(body).toEqual({ email: shopper.email });
      return Response.json({ ...challenge, deliveryChannel: "EMAIL" });
    }
    expect(path).toBe("/api/auth/email-login/confirm");
    expect(body).toEqual({ challengeId: challenge.challengeId, code: demoCode });
    signedIn = true;
    return Response.json(shopper);
  });
  submit("Login with OTP");
  fill("Registered email", shopper.email);
  submit("Send sign-in code");
  const dialog = within(await screen.findByRole("dialog", { name: "Sign in with your email" }));
  fill("Verification code", demoCode, dialog);
  submit("Verify and sign in", dialog);
  expect(await screen.findByRole("heading", { name: `Profile for ${shopper.email}` })).toBeTruthy();
});

it.each([
  { channel: "EMAIL", label: "Registered email", identifier: shopper.email },
  { channel: "SMS", label: "Verified mobile number", identifier: mobile },
])(
  "resets a password through $channel and returns to sign-in",
  async ({ channel, label, identifier }) => {
    const newPassword = "NewShopperPassword7!";
    openAccountFlow("/forgot-password", ({ path }) => {
      if (path === "/api/auth/password-reset/request") return Response.json(challenge);
      if (path === "/api/auth/password-reset/confirm") return new Response(null, { status: 204 });
      throw new Error(`Unexpected request: ${path}`);
    });
    fill("Send code by", channel);
    fill(label, identifier);
    submit("Send code");
    const dialog = within(await screen.findByRole("dialog", { name: "Verify your reset code" }));
    fill("Verification code", demoCode, dialog);
    fill("New password", newPassword, dialog);
    fill("Re-enter new password", password, dialog);
    submit("Reset password", dialog);
    expect(dialog.getByRole("alert").textContent).toBe("The new passwords do not match.");
    expect(requests).toHaveLength(1);
    fill("Re-enter new password", newPassword, dialog);
    submit("Reset password", dialog);
    expect(await screen.findByText("Password reset. Sign in with your new password.")).toBeTruthy();
    expect(requests).toEqual([
      { path: "/api/auth/password-reset/request", body: { channel, identifier } },
      {
        path: "/api/auth/password-reset/confirm",
        body: {
          challengeId: challenge.challengeId,
          code: demoCode,
          newPassword,
          confirmation: newPassword,
        },
      },
    ]);
  },
);
