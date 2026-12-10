import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { requestPhoneCode, verifyPhoneCode } from "../api";
import { PhoneLoginForm } from "./PhoneLoginForm";

vi.mock("../api", () => ({
  requestPhoneCode: vi.fn(),
  verifyPhoneCode: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("fills the six OTP slots from WebOTP and unlocks resend at expiry", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("OTPCredential", class {});
  const get = vi.fn().mockResolvedValue({ code: "012345" });
  vi.stubGlobal("navigator", Object.create(navigator, { credentials: { value: { get } } }));
  vi.mocked(requestPhoneCode).mockImplementation(async () => ({
    step: "otp",
    challengeId: "challenge",
    expiresAt: new Date(Date.now() + 180_000).toISOString(),
  }));

  const { container } = render(<PhoneLoginForm flow={{ mobileNumber: "09120001237", intent: "login", destination: "/dashboard" }}
    challenge={{ step: "otp", challengeId: "challenge", expiresAt: new Date(Date.now() + 80_000).toISOString() }}
    onChange={vi.fn()} onResend={vi.fn()} onVerified={vi.fn()} />);
  await act(async () => {});

  expect(screen.queryByLabelText("Phone number")).toBeNull();
  expect(screen.getByText("09120001237")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Change number" })).toBeTruthy();
  expect(container.querySelectorAll('[data-slot="input-otp-slot"]')).toHaveLength(6);
  const input = screen.getByLabelText<HTMLInputElement>("Verification code");
  expect(input.autocomplete).toBe("one-time-code");
  expect(input.value).toBe("012345");
  expect(get).toHaveBeenCalledWith(expect.objectContaining({ otp: { transport: ["sms"] } }));
  expect(verifyPhoneCode).not.toHaveBeenCalled();

  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Request again in 1:20" }).disabled).toBe(true);
  act(() => vi.advanceTimersByTime(79_000));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Request again in 0:01" }).disabled).toBe(true);
  act(() => vi.advanceTimersByTime(1_000));
  expect(screen.queryByLabelText("Verification code")).toBeNull();
  expect(get.mock.calls[0][0].signal.aborted).toBe(true);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Request again" })));
  expect(requestPhoneCode).toHaveBeenCalledWith("09120001237", "login");
});
