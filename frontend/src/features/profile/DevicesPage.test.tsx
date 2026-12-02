import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSessionStore } from "@/features/auth/session-store";
import DevicesPage from "./DevicesPage";
import {
  listDeviceSessions,
  revokeDeviceSession,
  type DeviceSession,
} from "./devices-api";

vi.mock("./devices-api", () => ({
  listDeviceSessions: vi.fn(),
  revokeDeviceSession: vi.fn(),
}));

const devices: DeviceSession[] = [
  {
    id: "current",
    current: true,
    deviceName: "Chrome on Windows",
    lastActiveAt: null,
    expiresAt: "2026-12-09T12:00:00Z",
  },
  {
    id: "phone",
    current: false,
    deviceName: "Safari on iOS",
    lastActiveAt: "2026-12-02T12:00:00Z",
    expiresAt: "2026-12-09T12:00:00Z",
  },
];

function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DevicesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("device sessions", () => {
  beforeEach(() => {
    useSessionStore
      .getState()
      .setTokens({ sessionId: "current", accessToken: "access" });
    vi.mocked(listDeviceSessions).mockReset().mockResolvedValue(devices);
    vi.mocked(revokeDeviceSession).mockReset().mockResolvedValue(undefined);
  });

  it("uses right-click to revoke only the selected remote device after confirmation", async () => {
    mount();
    const current = await screen.findByRole("region", { name: "This device" });
    expect(within(current).getByText("Chrome on Windows")).toBeTruthy();
    expect(within(current).queryByRole("button")).toBeNull();
    fireEvent.contextMenu(screen.getByText("Safari on iOS"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Log out device" }),
    );
    const confirmation = await screen.findByRole("dialog", {
      name: "Log out this device?",
    });
    expect(revokeDeviceSession).not.toHaveBeenCalled();
    vi.mocked(listDeviceSessions).mockResolvedValue(devices.slice(0, 1));
    fireEvent.click(
      within(confirmation).getByRole("button", { name: "Log out device" }),
    );
    await waitFor(() =>
      expect(revokeDeviceSession).toHaveBeenCalledWith("phone", "current"),
    );
    expect(
      await screen.findByText("No other devices are signed in."),
    ).toBeTruthy();
  });

  it("opens the action on a stationary touch hold", async () => {
    mount();
    const device = await screen.findByText("Safari on iOS");
    fireEvent(
      device,
      Object.assign(new Event("pointerdown", { bubbles: true }), {
        pointerType: "touch",
        isPrimary: true,
        clientX: 20,
        clientY: 20,
      }),
    );
    expect(
      await screen.findByRole(
        "button",
        { name: "Log out device" },
        { timeout: 1800 },
      ),
    ).toBeTruthy();
    expect(revokeDeviceSession).not.toHaveBeenCalled();
  });
});
