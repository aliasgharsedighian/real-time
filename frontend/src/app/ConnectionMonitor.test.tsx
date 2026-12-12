import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ApiError } from "@/shared/lib/api";
import { ConnectionStatus } from "@/shared/components/ConnectionStatus";
import { useConnectionWait } from "@/shared/lib/connection";
import { useSocketUnavailable } from "@/shared/lib/socket-availability";
import { ConnectionMonitor } from "./ConnectionMonitor";

const probe = vi.fn<typeof fetch>();
let online = true;

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  probe.mockImplementation(async () => Response.json({ status: "ok" }));
  vi.stubGlobal("fetch", probe);
});

afterEach(() => {
  useSocketUnavailable.setState(false);
  probe.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderMonitor(content?: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectionMonitor>
        <input aria-label="Draft" defaultValue="Unsent message" />
        {content}
        <ConnectionStatus />
      </ConnectionMonitor>
    </QueryClientProvider>,
  );
}

it("keeps the open screen interactive offline and clears the footer when HTTP recovers", async () => {
  online = false;
  renderMonitor();
  const draft = screen.getByRole<HTMLInputElement>("textbox", { name: "Draft" });
  expect(screen.getByText("Waiting for internet…")).toBeTruthy();
  expect(probe).not.toHaveBeenCalled();
  fireEvent.change(draft, { target: { value: "Edited offline" } });

  online = true;
  act(() => window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(screen.queryByText("Waiting for internet…")).toBeNull());
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  expect(draft.value).toBe("Edited offline");
  expect(probe).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/api/v1/health" }),
    expect.objectContaining({ cache: "no-store", credentials: "omit" }));
});

it("keeps failed page data loading through a server outage and refetches on recovery", async () => {
  probe.mockResolvedValueOnce(new Response("<html>wrong upstream</html>"));
  const load = vi.fn().mockRejectedValueOnce(new ApiError("Service unavailable", 503))
    .mockResolvedValue("New page data");
  function Page() {
    const query = useQuery({ queryKey: ["new-page"], queryFn: load, retry: false });
    const waiting = useConnectionWait(query.error);
    if (waiting || query.isPending) return <p>Loading new page…</p>;
    return <p>{query.data ?? "Could not load page"}</p>;
  }
  renderMonitor(<Page />);
  expect(await screen.findByText("Connecting…")).toBeTruthy();
  expect(screen.getByText("Loading new page…")).toBeTruthy();

  act(() => window.dispatchEvent(new Event("pageshow")));
  expect(await screen.findByText("New page data")).toBeTruthy();
  expect(screen.queryByText("Connecting…")).toBeNull();
});

it("reports the realtime outage without blocking the current screen", async () => {
  renderMonitor();
  act(() => useSocketUnavailable.setState(true));
  expect(screen.getByText("Connecting…")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Draft" })).toBeTruthy();
  act(() => useSocketUnavailable.setState(false));
  expect(screen.queryByText("Connecting…")).toBeNull();
  await waitFor(() => expect(probe).toHaveBeenCalled());
});
