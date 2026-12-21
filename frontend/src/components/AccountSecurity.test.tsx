import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import AccountSecurity from "./AccountSecurity";
import { getAccountData, updateAccountData } from "../services/orderService";

const refreshUser = vi.fn(async () => {});
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 17, fullName: "Admin shopper", admin: true }, refreshUser }),
}));
vi.mock("../services/orderService", () => ({
  getAccountData: vi.fn(),
  updateAccountData: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
if (typeof HTMLDialogElement.prototype.showModal !== "function") {
  Object.defineProperties(HTMLDialogElement.prototype, {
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

it("shows current contacts and requires a password and new-email OTP to change email", async () => {
  vi.mocked(getAccountData).mockResolvedValue({
    email: "admin@gmail.com",
    mobile: "+919876543210",
    mobileVerified: true,
    emailOtpAvailable: true,
    smsOtpAvailable: true,
  });
  vi.mocked(updateAccountData)
    .mockResolvedValueOnce({ challengeId: "email-challenge", deliveryChannel: "EMAIL" })
    .mockResolvedValueOnce(undefined);
  render(
    <MemoryRouter>
      <AccountSecurity />
    </MemoryRouter>,
  );
  await screen.findByText("admin@gmail.com", { exact: true });
  expect(screen.getByText("Verified", { exact: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Change email$/ }));
  const emailCard = within(
    screen.getByRole("heading", { name: "Email address" }).closest("article")!,
  );
  fireEvent.change(emailCard.getByLabelText("Current password", { exact: true }), {
    target: { value: "test-password" },
  });
  fireEvent.change(screen.getByLabelText("New email address", { exact: true }), {
    target: { value: "updated@gmail.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
  await screen.findByRole("heading", { name: "Verify email address" });
  expect(updateAccountData).toHaveBeenCalledWith("/api/account/security/email/request", "POST", {
    email: "updated@gmail.com",
    password: "test-password",
  });
  fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
  vi.mocked(getAccountData).mockResolvedValue({
    email: "updated@gmail.com",
    mobile: "+919876543210",
    mobileVerified: true,
    emailOtpAvailable: true,
    smsOtpAvailable: true,
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify and update" }));
  await screen.findByText("updated@gmail.com", { exact: true });
  expect(updateAccountData).toHaveBeenCalledWith("/api/account/security/email/confirm", "POST", {
    challengeId: "email-challenge",
    code: "123456",
  });
  expect(refreshUser).toHaveBeenCalled();
});

it("uses OTP authorization when the password is forgotten and allows email fallback for a mobile change", async () => {
  vi.mocked(getAccountData).mockResolvedValue({
    email: "admin@gmail.com",
    mobile: "+919876543210",
    mobileVerified: true,
    emailOtpAvailable: true,
    smsOtpAvailable: false,
  });
  vi.mocked(updateAccountData)
    .mockResolvedValueOnce({ challengeId: "recovery-code", deliveryChannel: "EMAIL" })
    .mockResolvedValueOnce({ challengeId: "mobile-change", deliveryChannel: "EMAIL" })
    .mockResolvedValueOnce(undefined);
  render(
    <MemoryRouter>
      <AccountSecurity />
    </MemoryRouter>,
  );
  await screen.findByText("+919876543210");
  fireEvent.click(screen.getByRole("button", { name: "Change mobile number" }));
  fireEvent.click(screen.getByRole("button", { name: "Forgot password? Verify by OTP instead" }));
  fireEvent.click(screen.getByRole("button", { name: "Send account code" }));
  await screen.findByLabelText("Code sent to current contact");
  fireEvent.change(screen.getByLabelText("Code sent to current contact"), {
    target: { value: "111111" },
  });
  fireEvent.change(screen.getByLabelText("New mobile number"), { target: { value: "9876543211" } });
  fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
  await screen.findByRole("heading", { name: "Verify mobile number" });
  expect(updateAccountData).toHaveBeenCalledWith("/api/account/security/mobile/request", "POST", {
    mobile: "9876543211",
    recoveryChallengeId: "recovery-code",
    recoveryCode: "111111",
  });
  vi.mocked(getAccountData).mockResolvedValue({
    email: "admin@gmail.com",
    mobile: "+919876543211",
    mobileVerified: false,
    emailOtpAvailable: true,
    smsOtpAvailable: false,
  });
  fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "222222" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and update" }));
  await screen.findByText("Not verified", { exact: true });
});
