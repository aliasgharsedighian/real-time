import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSocketUnavailable } from "@/shared/lib/socket-availability";
import { ConnectionGate } from "./ConnectionGate";

const probe = vi.fn<typeof fetch>();
const apiAnswer = () => Response.json({ statusCode: 401 }, { status: 401 });
let online = true;

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.stubGlobal("fetch", probe);
  // jsdom does not implement modal dialogs.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});

afterEach(() => {
  useSocketUnavailable.setState(false);
  probe.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

function renderGate() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectionGate>
        <input aria-label="Draft" defaultValue="Unsent message" />
      </ConnectionGate>
    </QueryClientProvider>,
  );
}

it("shows the internet outage and keeps the current screen on reconnection", async () => {
  online = false;
  const { getByLabelText } = renderGate();
  const draft = getByLabelText("Draft");
  expect(screen.getByRole("dialog", { name: "You’re offline" })).toBeTruthy();
  expect(probe).not.toHaveBeenCalled();

  probe.mockResolvedValue(apiAnswer());
  online = true;
  act(() => window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(getByLabelText("Draft")).toBe(draft);
});

it("shows a server outage while online and accepts an unauthenticated API answer on retry", async () => {
  probe.mockResolvedValueOnce(new Response("<html>wrong upstream</html>", {
    headers: { "content-type": "text/html" },
  }));
  renderGate();
  expect(await screen.findByRole("dialog", { name: "Can’t reach BatGram" })).toBeTruthy();
  probe.mockResolvedValueOnce(apiAnswer());

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(probe).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/api/v1/auth/user-info" }),
    expect.objectContaining({ cache: "no-store", credentials: "omit" }));
});

it("keeps the outage visible until the realtime connection recovers", async () => {
  probe.mockResolvedValue(apiAnswer());
  renderGate();
  act(() => useSocketUnavailable.setState(true));
  expect(screen.getByRole("dialog", { name: "Chat connection unavailable" })).toBeTruthy();
  act(() => useSocketUnavailable.setState(false));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(probe).toHaveBeenCalled());
});
